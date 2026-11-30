import { usePageMeta } from "@/layout/usePageMeta";
import { MapCanvas } from "@/map/MapCanvas";
import { pages } from "@/routes";
import { ChapterPanel } from "@/story/ChapterPanel";
import { JourneyIntro } from "@/story/JourneyIntro";
import { ScrollHint } from "@/story/ScrollHint";
import { Story } from "@/story/Story";
import { Timeline } from "@/story/Timeline";
import { useExplored } from "@/story/useExplored";

/**
 * Home: who I am, pinned above the map film. Scrolling flies the camera; panel and
 * timeline follow it.
 */
export default function JourneyPage() {
  const heading = usePageMeta(pages.journey);
  useExplored();
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="sr-only">
        Molly Ryan: my journey from Cape Town to Salzburg and Brittany
      </h1>
      <MapCanvas />
      <Story />
      <ChapterPanel intro={<JourneyIntro />} />
      <ScrollHint />
      <Timeline />
    </>
  );
}
