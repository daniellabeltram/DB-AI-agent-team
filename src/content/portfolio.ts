// Portfolio photos in public/work/ (served at /work/). Each has <stem>-640.webp and <stem>-1280.webp.
// w and h are the intrinsic size of the 1280 file; the 640 file has the same ratio.
// Plain data, no imports. Alt text describes the photo; add new photos here only.

export type PortfolioCategory = "couples" | "graduations" | "headshots" | "babies" | "events" | "real-estate";

export interface PortfolioPhoto {
  id: string;
  stem: string;
  category: PortfolioCategory;
  alt: string;
  w: number;
  h: number;
}

export const CATEGORY_LABELS: Readonly<Record<PortfolioCategory, string>> = {
  couples: "Couples",
  graduations: "Graduations",
  headshots: "Headshots",
  babies: "Babies",
  events: "Events",
  "real-estate": "Real estate",
};

export const CATEGORY_ORDER: readonly PortfolioCategory[] = ["couples", "graduations", "headshots", "babies", "events", "real-estate"];

export const PORTFOLIO: readonly PortfolioPhoto[] = [
  { id: "couple-sunset", stem: "couple-sunset", category: "couples", alt: "A couple standing close together on the beach at sunset", w: 853, h: 1280 },
  { id: "engagement-beach", stem: "engagement-beach", category: "couples", alt: "A black-and-white photo of a couple embracing on the beach, with \"she said yes\" written in the sand", w: 1280, h: 853 },
  { id: "graduation-letter", stem: "graduation-letter", category: "graduations", alt: "A graduate in cap and gown posing on a giant letter U", w: 1034, h: 1280 },
  { id: "graduation-ceremony", stem: "graduation-ceremony", category: "graduations", alt: "A graduate in uniform holding a certificate at a ceremony", w: 932, h: 1280 },
  { id: "graduation-group", stem: "graduation-group", category: "graduations", alt: "A group of graduates wearing sashes on brick steps", w: 1038, h: 1280 },
  { id: "headshot-suit", stem: "headshot-suit", category: "headshots", alt: "A man in a navy suit standing by white columns", w: 1031, h: 1280 },
  { id: "headshot-studio", stem: "headshot-studio", category: "headshots", alt: "A studio headshot of a woman dressed in black", w: 853, h: 1280 },
  { id: "headshot-portrait", stem: "headshot-portrait", category: "headshots", alt: "A smiling headshot of a woman dressed in black", w: 1058, h: 1280 },
  { id: "baby-bear", stem: "baby-bear", category: "babies", alt: "A baby dressed in a teddy-bear costume", w: 853, h: 1280 },
  { id: "baby-smile", stem: "baby-smile", category: "babies", alt: "A smiling baby in a blue gingham outfit", w: 853, h: 1280 },
  { id: "event-cookies", stem: "event-cookies", category: "events", alt: "Strawberry-decorated birthday cookies", w: 853, h: 1280 },
  { id: "event-market", stem: "event-market", category: "events", alt: "A vendor table at a market event", w: 1159, h: 1280 },
  { id: "real-estate-living", stem: "real-estate-living", category: "real-estate", alt: "A bright, airy living room", w: 1210, h: 823 },
];

/** Photos shown on the home page, in order. */
export const HOME_WORK_IDS: readonly string[] = ["couple-sunset", "graduation-letter", "headshot-suit", "baby-bear", "event-cookies", "real-estate-living"];

export const HERO = { w: 1600, h: 1200, alt: "A couple on the beach at golden hour, seen from a distance as the sun sets" } as const;
export const DANIELLA = { w: 600, h: 900, alt: "Daniella, smiling, sitting by Christmas trees" } as const;
