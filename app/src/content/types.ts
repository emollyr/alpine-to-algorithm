/** Map is always top-down (pitch 0, bearing 0), so a camera is just where + how close. */
export interface CameraPreset {
  center: [lng: number, lat: number];
  zoom: number;
}

export interface Chapter {
  id: string;
  title: string;
  place: string;
  /** Date or range label shown to the reader */
  when?: string;
  body: string;
  /** Where the camera rests while this chapter's card is centred on screen */
  camera: CameraPreset;
}
