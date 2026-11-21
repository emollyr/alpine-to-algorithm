import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "@/lib/useReducedMotion";

interface FigureProps {
  src: string;
  alt: string;
  /** Intrinsic size, so the page doesn't jump while the image loads */
  width: number;
  height: number;
  /**
   * Optional large version: clicking the figure opens it in a zoom/pan viewer
   * (PhotoSwipe). Only downloaded when the viewer opens.
   */
  zoom?: { src: string; width: number; height: number };
  children?: ReactNode; // caption
}

/** An image with a caption, for project pages (use from MDX). */
export function Figure({ src, alt, width, height, zoom, children }: FigureProps) {
  const img = <img src={src} alt={alt} width={width} height={height} loading="lazy" />;
  return (
    <figure className="figure">
      {zoom ? <ZoomLink zoom={zoom}>{img}</ZoomLink> : img}
      {children && <figcaption>{children}</figcaption>}
    </figure>
  );
}

/**
 * Wraps an image in a link to its large version. Without JS it simply opens
 * the image; with JS, PhotoSwipe (loaded on demand) shows it full screen with
 * pinch/wheel zoom and drag to pan.
 */
function ZoomLink({
  zoom,
  children,
}: {
  zoom: NonNullable<FigureProps["zoom"]>;
  children: ReactNode;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lightbox: { destroy: () => void } | undefined;
    let cancelled = false;
    void Promise.all([
      import("photoswipe/lightbox"),
      import("photoswipe/style.css"),
    ]).then(([{ default: PhotoSwipeLightbox }]) => {
      if (cancelled) return;
      const lb = new PhotoSwipeLightbox({
        gallery: el,
        pswpModule: () => import("photoswipe"),
        showHideAnimationType: reduced ? "none" : "zoom",
        // Opens filling the screen width (scroll to read down); a click/tap
        // toggles to the whole image
        initialZoomLevel: (z) =>
          z.panAreaSize && z.elementSize
            ? Math.min(z.panAreaSize.x / z.elementSize.x, 1)
            : 1,
        secondaryZoomLevel: "fit",
        maxZoomLevel: 2,
        // Plain wheel pans; ctrl+wheel (and trackpad pinch) zooms
        wheelToZoom: false,
        bgOpacity: 0.92,
      });
      // PhotoSwipe's ctrl+wheel zoom is very slow; zoom faster, about the pointer
      lb.on("wheel", (e) => {
        const slide = lb.pswp?.currSlide;
        const ev = e.originalEvent;
        if (!slide || !ev.ctrlKey) return; // plain scroll: let PhotoSwipe pan
        e.preventDefault();
        // Mouse wheel notches are ~100 units; trackpad pinch sends many small ones
        const perUnit =
          ev.deltaMode === 1 ? 0.12 : Math.abs(ev.deltaY) >= 50 ? 0.004 : 0.012;
        const level = slide.currZoomLevel * 2 ** (-ev.deltaY * perUnit);
        const { min, max } = slide.zoomLevels;
        slide.zoomTo(Math.min(max, Math.max(min, level)), {
          x: ev.clientX,
          y: ev.clientY,
        });
      });
      lb.init();
      lightbox = lb;
    });
    return () => {
      cancelled = true;
      lightbox?.destroy();
    };
  }, [reduced]);

  return (
    <a
      ref={ref}
      className="figure-zoom"
      href={zoom.src}
      data-pswp-width={zoom.width}
      data-pswp-height={zoom.height}
      target="_blank"
      rel="noreferrer"
      aria-label="Open a zoomable full-size view"
    >
      {children}
      <span className="figure-zoom-hint" aria-hidden="true">
        Click to zoom
      </span>
    </a>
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
