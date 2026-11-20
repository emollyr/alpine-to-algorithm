import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { renderHead } from "./sitePages";

// The real template, as Prettier formats it (attributes may wrap over lines)
const template = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const meta = { path: "/about", title: "About", description: 'CV & "pubs"' };

describe("renderHead", () => {
  it("replaces the title and description in index.html", () => {
    const html = renderHead(template, meta);
    expect(html).toContain("<title>About · Alpine to Algorithm</title>");
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html).toContain('content="CV &amp; &quot;pubs&quot;"');
  });

  it("adds absolute share URLs only when the site URL is known", () => {
    expect(renderHead(template, meta)).not.toContain("og:url");
    const html = renderHead(template, meta, "https://example.org/repo/");
    expect(html).toContain(
      '<link rel="canonical" href="https://example.org/repo/about/" />',
    );
    expect(html).toContain('content="https://example.org/repo/og-image.png"');
  });
});
