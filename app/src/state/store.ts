import { create } from "zustand";

interface StoryState {
  /**
   * Eased scroll position along the route: 0 = chapter 0, 1 = chapter 1, ...
   * Changes every animation frame: read it with useStory.subscribe and write
   * to the DOM, or select something coarser (e.g. Math.round) to re-render.
   */
  progress: number;
  setProgress: (t: number) => void;
  /** Width (px) of the chapter panel covering the left of the map; 0 on phones */
  panelInset: number;
  setPanelInset: (px: number) => void;
  /** Place id highlighted on the map by hovering/focusing a link in the chapter panel */
  activePlace: string | null;
  setActivePlace: (id: string | null) => void;
  /** The visitor has moved the film themselves (scroll, keys, timeline), not just landed */
  explored: boolean;
  setExplored: () => void;
}

export const useStory = create<StoryState>((set) => ({
  progress: 0,
  setProgress: (progress) => set({ progress }),
  panelInset: 0,
  setPanelInset: (panelInset) => set({ panelInset }),
  activePlace: null,
  setActivePlace: (activePlace) => set({ activePlace }),
  explored: false,
  setExplored: () => set({ explored: true }),
}));
