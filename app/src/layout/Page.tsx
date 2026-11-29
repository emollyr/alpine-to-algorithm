import type { ReactNode } from "react";
import { usePageMeta } from "./usePageMeta";

interface Props {
  title: string;
  /** Line under the heading, part of it (e.g. a project's themed subtitle) */
  subtitle?: string;
  description: string;
  /** Short line under the heading; defaults to nothing */
  intro?: ReactNode;
  /** Shown edge to edge above the column, e.g. a full-screen map */
  hero?: ReactNode;
  children?: ReactNode;
}

/** A normal reading page: heading, optional intro, content in a readable column. */
export function Page({ title, subtitle, description, intro, hero, children }: Props) {
  const heading = usePageMeta({ title, description });
  return (
    <>
      {hero}
      <div className="page">
        <header className="page-header" id="page-start">
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
          {intro && <p className="page-intro">{intro}</p>}
        </header>
        {children}
      </div>
    </>
  );
}
