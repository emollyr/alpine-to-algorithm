import { useEffect } from "react";
import scrollama from "scrollama";
import { chapters } from "@/content/chapters";
import { useStory } from "@/state/store";
import { ChapterCard } from "./ChapterCard";

export function Scroller() {
  const setActiveIndex = useStory((s) => s.setActiveIndex);

  useEffect(() => {
    const scroller = scrollama();
    scroller
      .setup({ step: ".step", offset: 0.5 })
      .onStepEnter(({ index }) => setActiveIndex(index));
    const onResize = () => scroller.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      scroller.destroy();
    };
  }, [setActiveIndex]);

  return (
    <main className="story">
      {chapters.map((c) => (
        <section key={c.id} id={c.id} className="step" aria-label={c.title}>
          <ChapterCard chapter={c} />
        </section>
      ))}
    </main>
  );
}
