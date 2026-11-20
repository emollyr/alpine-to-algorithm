import type { ReactNode } from "react";
import { usePageMeta } from "./usePageMeta";

interface Props {
  title: string;
  description: string;
  /** Short line under the heading; defaults to nothing */
  intro?: ReactNode;
  children?: ReactNode;
}

/** A normal reading page: heading, optional intro, content in a readable column. */
export function Page({ title, description, intro, children }: Props) {
  const heading = usePageMeta({ title, description });
  return (
    <div className="page">
      <header className="page-header">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {intro && <p className="page-intro">{intro}</p>}
      </header>
      {children}
    </div>
  );
}
