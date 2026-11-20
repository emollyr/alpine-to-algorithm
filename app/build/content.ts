import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { projectSchema, type Entry } from "../src/content/schema";

/** Collection name = folder under src/content/, holding one .mdx file per entry. */
export const collections = { projects: projectSchema } as const;
type CollectionName = keyof typeof collections;
type EntryOf<N extends CollectionName> = Entry<z.output<(typeof collections)[N]>>;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const contentDir = (root: string, name: CollectionName) =>
  path.join(root, "src", "content", name);

/** Read and validate one entry's frontmatter; throws with the file name on any problem. */
export function readEntry<N extends CollectionName>(file: string, name: N): EntryOf<N> {
  const slug = path.basename(file, ".mdx");
  if (!SLUG.test(slug))
    throw new Error(`${file}: file name must be kebab-case (it's the URL)`);
  const match = FRONTMATTER.exec(fs.readFileSync(file, "utf8"));
  const result = collections[name].safeParse(match ? parseYaml(match[1]) : {});
  if (!result.success) {
    throw new Error(`${file}: invalid frontmatter\n${z.prettifyError(result.error)}`);
  }
  return { ...(result.data as z.output<(typeof collections)[N]>), slug };
}

export function readCollection<N extends CollectionName>(
  root: string,
  name: N,
): EntryOf<N>[] {
  const dir = contentDir(root, name);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mdx"))
    .map((f) => readEntry(path.join(dir, f), name));
}

/**
 * `import meta from "./x.mdx?meta"` gives just the validated frontmatter (+ slug)
 * as JSON, so list pages and the Journey links don't pull in every body.
 * The full page is the normal `import Body from "./x.mdx"` (compiled by MDX).
 */
export function contentMeta(): Plugin {
  // Resolved to a virtual "<file>.meta.js" id: MDX ignores query strings and
  // would otherwise compile it again as a page
  const PREFIX = "\0content-meta:";
  const SUFFIX = ".meta.js";
  return {
    name: "content-meta",
    enforce: "pre",
    async resolveId(source, importer) {
      if (!source.endsWith(".mdx?meta")) return null;
      const file = await this.resolve(source.slice(0, -"?meta".length), importer, {
        skipSelf: true,
      });
      return file && `${PREFIX}${file.id}${SUFFIX}`;
    },
    load(id) {
      if (!id.startsWith(PREFIX)) return null;
      const file = id.slice(PREFIX.length, -SUFFIX.length);
      const name = path.basename(path.dirname(file));
      if (!(name in collections)) throw new Error(`${file}: not in a known collection`);
      this.addWatchFile(file);
      return `export default ${JSON.stringify(readEntry(file, name as CollectionName))};`;
    },
  };
}
