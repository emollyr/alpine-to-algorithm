import type { Chapter } from "@/content/types";

export function ChapterCard({ chapter }: { chapter: Chapter }) {
  return (
    <article className="card">
      <p className="place">
        {chapter.place}
        {chapter.when ? `, ${chapter.when}` : ""}
      </p>
      <h2>{chapter.title}</h2>
      <p>{chapter.body}</p>
    </article>
  );
}
