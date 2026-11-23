/** Map is always top-down (pitch 0, bearing 0), so a camera is just where + how close. */
export interface CameraPreset {
  center: [lng: number, lat: number];
  zoom: number;
}

/** In-site link, e.g. { label: "Course notes", to: "/notes" } */
export interface Link {
  label: string;
  to: string;
  /** Place id (content/places.ts) to highlight on the map while the link is hovered */
  place?: string;
}

/** A marker on the Journey map, named only on hover */
export interface Place {
  id: string;
  name: string;
  /** [longitude, latitude] */
  coords: [lng: number, lat: number];
}

/** ISO dates, "YYYY" or "YYYY-MM"; no `end` = ongoing */
export interface DateRange {
  start: string;
  end?: string;
}

export interface Chapter {
  /** Also the URL hash: /#salzburg */
  id: string;
  title: string;
  place: string;
  /** Shown in the chapter panel and under its stop on the timeline */
  when: DateRange;
  body: string;
  /** Extra links. Projects/notes/hikes that name this chapter are added automatically. */
  links?: Link[];
  /** Where the camera rests during this chapter */
  camera: CameraPreset;
}
