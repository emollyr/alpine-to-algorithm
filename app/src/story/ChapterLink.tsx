import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { scrollToChapter } from "./track";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { chapterId: string };

/**
 * A real `#chapter` link (works without JS, can be opened in a new tab) that
 * glides there instead of jumping when clicked normally.
 */
export function ChapterLink({ chapterId, onClick, children, ...rest }: Props) {
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }
    e.preventDefault();
    scrollToChapter(chapterId);
  };
  return (
    <a href={`#${chapterId}`} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
