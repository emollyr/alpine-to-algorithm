import { create } from "zustand";

interface StoryState {
  activeIndex: number;
  setActiveIndex: (i: number) => void;
}

export const useStory = create<StoryState>((set) => ({
  activeIndex: 0,
  setActiveIndex: (activeIndex) => set({ activeIndex }),
}));
