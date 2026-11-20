import { usePageMeta } from "@/layout/usePageMeta";
import { MapCanvas } from "@/map/MapCanvas";
import { pages } from "@/routes";
import { ChapterPanel } from "@/story/ChapterPanel";
import { Story } from "@/story/Story";
import { Timeline } from "@/story/Timeline";

/** Home: the map film. Scrolling flies the camera; panel and timeline follow it. */
export default function JourneyPage() {
  const heading = usePageMeta(pages.journey);
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="sr-only">
        The journey: Cape Town to Salzburg to Brittany
      </h1>
      <MapCanvas />
      <Story />
      <ChapterPanel />
      <Timeline />
    </>
  );
}
