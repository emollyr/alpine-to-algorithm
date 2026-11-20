/**
 * About page content. No email address on purpose: the site is public and
 * scraped; LinkedIn is the contact route.
 */
export interface Publication {
  citation: string;
  year: number;
  /** https://doi.org/... or another stable link */
  href?: string;
  /** One honest line on what I contributed */
  role: string;
}

export interface Profile {
  name: string;
  bio: string[];
  linkedin?: string;
  /** PDF in app/public/, e.g. "cv.pdf" (served under the site's base path) */
  cvFile?: string;
  /** Short readable CV on the page, newest first */
  cv: { when: string; what: string; where: string }[];
  publications: Publication[];
}

export const profile: Profile = {
  name: "Molly Ryan",
  bio: [
    "TODO: two or three sentences about you, what drew you from Cape Town to Earth observation, and what you're working towards.",
  ],
  linkedin: undefined, // TODO: "https://www.linkedin.com/in/..."
  cvFile: undefined, // TODO: put cv.pdf in app/public/ and set "cv.pdf"
  cv: [
    {
      when: "2026 – 2028",
      what: "MSc Copernicus Master in Digital Earth",
      where: "Paris Lodron University Salzburg · Université Bretagne Sud",
    },
    { when: "TODO", what: "TODO: previous degree / role", where: "Cape Town" },
  ],
  publications: [
    // TODO, e.g.:
    // {
    //   citation: "Author, A., Ryan, M., ... (2025). Title. Journal, 12(3), 45–67.",
    //   year: 2025,
    //   href: "https://doi.org/...",
    //   role: "Processed and quality-checked the field data for section 3.",
    // },
  ],
};
