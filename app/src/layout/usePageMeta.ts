import { createContext, useContext, useEffect, useRef } from "react";
import { documentTitle } from "@/routes";

/**
 * Key of the current in-app navigation, or null on the first page load.
 * Provided by SiteLayout; pages use it to move focus to their heading.
 */
export const NavigationKey = createContext<string | null>(null);

/**
 * Sets the tab title and meta description, and after an in-app navigation
 * moves focus to the page's <h1> (attach the returned ref), so screen reader
 * and keyboard users start at the new content, as on a full page load.
 */
export function usePageMeta({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const navigationKey = useContext(NavigationKey);

  useEffect(() => {
    document.title = documentTitle(title);
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", description);
  }, [title, description]);

  useEffect(() => {
    if (navigationKey) heading.current?.focus({ preventScroll: true });
  }, [navigationKey]);

  return heading;
}
