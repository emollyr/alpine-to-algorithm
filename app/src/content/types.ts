/** Map is always top-down (pitch 0, bearing 0), so a camera is just where + how close. */
export interface CameraPreset {
  center: [lng: number, lat: number];
  zoom: number;
}

/** In-site link, e.g. { label: "Projects", to: "/projects" } */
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
  /** Field of work at this stage, e.g. "Earth Observation & Geoinformatics" */
  title: string;
  /** Role at the time, shown under the title, e.g. "Graduate Data Scientist at Zutari" */
  subtitle?: string;
  place: string;
  /** Shown in the chapter panel and under its stop on the timeline */
  when: DateRange;
  body: string;
  /** Place id (content/places.ts) whose name shows on the map while this chapter is current */
  marker?: string;
  /** Extra links. Projects that name this chapter are added automatically. */
  links?: Link[];
  /** Where the camera rests during this chapter */
  camera: CameraPreset;
}
