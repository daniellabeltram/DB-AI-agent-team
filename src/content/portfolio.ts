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
  { id: "baby-bear", stem: "baby-bear", category: "babies", alt: "A baby dressed in a teddy-bear costume", w: 853, h: 1280 },
  { id: "baby-smile", stem: "baby-smile", category: "babies", alt: "A smiling baby in a blue gingham outfit", w: 853, h: 1280 },
  { id: "event-cookies", stem: "event-cookies", category: "events", alt: "Strawberry-decorated birthday cookies", w: 853, h: 1280 },
  { id: "event-market", stem: "event-market", category: "events", alt: "A vendor table at a market event", w: 1159, h: 1280 },
  // Owner's Instagram photos, added 2026-12-04 (sent by the owner; resized, metadata stripped).
  { id: "couple-beach-run", stem: "couple-beach-run", category: "couples", alt: "A black-and-white photo of a couple running hand in hand toward the waves", w: 973, h: 1280 },
  { id: "couple-terrace-kiss", stem: "couple-terrace-kiss", category: "couples", alt: "A couple in white sharing a kiss on a coral-stone terrace above the ocean at dusk", w: 970, h: 1280 },
  { id: "couple-ocean-sunset", stem: "couple-ocean-sunset", category: "couples", alt: "A couple in white embracing by the ocean as the sun rises behind the clouds", w: 864, h: 1280 },
  { id: "graduation-oak-tree", stem: "graduation-oak-tree", category: "graduations", alt: "A graduate in a navy cap and gown looking up under the branches of an oak tree", w: 1012, h: 1280 },
  { id: "graduation-fau-stole", stem: "graduation-fau-stole", category: "graduations", alt: "A smiling graduate wearing a stole and honor cords on campus", w: 1044, h: 1280 },
  { id: "graduation-gingham-field", stem: "graduation-gingham-field", category: "graduations", alt: "A smiling young woman in a green gingham dress standing in a sunlit field", w: 968, h: 1280 },
  { id: "graduation-gingham-fence", stem: "graduation-gingham-fence", category: "graduations", alt: "A young woman in a gingham dress leaning on a wooden fence in a park", w: 972, h: 1280 },
  { id: "headshot-red-tie", stem: "headshot-red-tie", category: "headshots", alt: "A young man in a dark suit and red tie in front of a steel sculpture", w: 1051, h: 1280 },
  { id: "headshot-navy-columns", stem: "headshot-navy-columns", category: "headshots", alt: "A man in a navy suit leaning against a white column in the sun", w: 1042, h: 1280 },
  { id: "baby-strawberry-birthday", stem: "baby-strawberry-birthday", category: "babies", alt: "A laughing baby in a party hat and strawberry outfit beneath strawberry balloons", w: 966, h: 1280 },
  { id: "baby-bunny-ears", stem: "baby-bunny-ears", category: "babies", alt: "A smiling toddler wearing blue bunny ears outdoors", w: 970, h: 1280 },
  { id: "event-easter-bunny", stem: "event-easter-bunny", category: "events", alt: "A toddler giving a high five to the Easter bunny", w: 969, h: 1280 },
  { id: "event-jockey", stem: "event-jockey", category: "events", alt: "A sepia photo of a jockey riding a racehorse along the track", w: 974, h: 1280 },
  { id: "event-paddock", stem: "event-paddock", category: "events", alt: "A sepia photo of jockeys and racehorses leaving the paddock", w: 970, h: 1280 },
  { id: "real-estate-living", stem: "real-estate-living", category: "real-estate", alt: "A bright, airy living room", w: 1210, h: 823 },
];

/** Photos shown on the home page, in order. */
export const HOME_WORK_IDS: readonly string[] = ["couple-sunset", "graduation-letter", "headshot-suit", "baby-bear", "event-cookies", "real-estate-living"];

export const HERO = { w: 1600, h: 1200, alt: "A couple on the beach at golden hour, seen from a distance as the sun sets" } as const;
export const DANIELLA = { w: 720, h: 900, alt: "Daniella, smiling, sitting in front of Christmas trees" } as const;
