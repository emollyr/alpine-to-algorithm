import { create } from "zustand";

interface StoryState {
  /** Eased scroll position along the route: 0 = chapter 0, 1 = chapter 1, ... */
  progress: number;
  setProgress: (t: number) => void;
}

export const useStory = create<StoryState>((set) => ({
  progress: 0,
  setProgress: (progress) => set({ progress }),
}));
