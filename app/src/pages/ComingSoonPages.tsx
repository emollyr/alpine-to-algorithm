import { Page } from "@/layout/Page";
import { pages } from "@/routes";

// Pages that are in the menu but not built yet (see the plan's phases 4-6).

export function NotesPage() {
  return (
    <Page {...pages.notes} intro={pages.notes.description}>
      <p>
        Coming soon: notes from my remote sensing course, starting with exam revision.
      </p>
    </Page>
  );
}

export function HikesPage() {
  return (
    <Page {...pages.hikes} intro={pages.hikes.description}>
      <p>
        Coming soon: hikes with photos, a short write-up and, where the signal held, the
        route.
      </p>
    </Page>
  );
}

export function TracksPage() {
  return (
    <Page {...pages.tracks}>
      <p>
        Coming soon: a map of where I've been since arriving in Salzburg, built from my
        own location data with privacy rules applied first.
      </p>
    </Page>
  );
}
