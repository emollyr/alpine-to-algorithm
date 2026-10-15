export interface CameraPreset {
  center: [lng: number, lat: number];
  zoom: number;
  pitch: number;
  bearing: number;
  /** Flight duration in ms (ignored when reduced motion is on) */
  duration?: number;
}

export interface Chapter {
  id: string;
  title: string;
  place: string;
  /** Date or range label shown to the reader */
  when?: string;
  body: string;
  camera: CameraPreset;
  /** IDs of map layers to show while this chapter is active (see map/layers.ts) */
  layers?: string[];
}
