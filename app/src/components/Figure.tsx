import type { ReactNode } from "react";
import { useReducedMotion } from "@/lib/useReducedMotion";

interface FigureProps {
  src: string;
  alt: string;
  /** Intrinsic size, so the page doesn't jump while the image loads */
  width: number;
  height: number;
  children?: ReactNode; // caption
}

/** An image with a caption, for project pages (use from MDX). */
export function Figure({ src, alt, width, height, children }: FigureProps) {
  return (
    <figure className="figure">
      <img src={src} alt={alt} width={width} height={height} loading="lazy" />
      {children && <figcaption>{children}</figcaption>}
    </figure>
  );
}

interface TimelapseProps {
  src: string;
  /** Still frame shown before playing (and instead of autoplay with reduced motion) */
  poster: string;
  /** What the animation shows, for screen readers */
  label: string;
  width: number;
  height: number;
  children?: ReactNode; // caption
}

/**
 * A silent looping animation (MP4, far smaller than the original GIF). Plays
 * automatically unless the reader prefers reduced motion; always pausable.
 */
export function Timelapse({
  src,
  poster,
  label,
  width,
  height,
  children,
}: TimelapseProps) {
  const reduced = useReducedMotion();
  return (
    <figure className="figure">
      <video
        src={src}
        poster={poster}
        aria-label={label}
        width={width}
        height={height}
        autoPlay={!reduced}
        muted
        loop
        playsInline
        controls
        preload="metadata"
      />
      {children && <figcaption>{children}</figcaption>}
    </figure>
  );
}
