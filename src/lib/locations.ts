// Location presets (contract C-5). Pure data: no DOM, network or env access.
// All coordinates are flagged "verify before launch" (owner default). The forecast function only ever
// uses coordinates from this table, never from the request.

export const LOCATION_IDS = [
  "port-st-lucie",
  "wellington",
  "west-palm-beach",
  "boynton-beach",
  "delray-beach",
  "fort-lauderdale-beach",
  "coral-springs",
] as const;

export type LocationId = (typeof LOCATION_IDS)[number];

export interface Location {
  readonly id: LocationId;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  /** Atlantic-facing beach preset: uses the stricter wind curve and gets the "sunset is behind the land" hint. */
  readonly beach: boolean;
  /** Always true in v1: the owner must confirm each pin before launch. */
  readonly verifyBeforeLaunch: true;
}

export const LOCATIONS: Readonly<Record<LocationId, Location>> = {
  // Owner request 2026-12-04: Port St. Lucie, Wellington and Boynton Beach replace Miami Beach and Key Biscayne.
  "port-st-lucie": { id: "port-st-lucie", name: "Port St. Lucie", lat: 27.293, lon: -80.35, beach: false, verifyBeforeLaunch: true },
  "wellington": { id: "wellington", name: "Wellington", lat: 26.659, lon: -80.241, beach: false, verifyBeforeLaunch: true },
  "boynton-beach": { id: "boynton-beach", name: "Boynton Beach (Oceanfront Park)", lat: 26.528, lon: -80.06, beach: true, verifyBeforeLaunch: true },
  "coral-springs": { id: "coral-springs", name: "Coral Springs", lat: 26.271, lon: -80.271, beach: false, verifyBeforeLaunch: true },
  "fort-lauderdale-beach": { id: "fort-lauderdale-beach", name: "Fort Lauderdale Beach", lat: 26.122, lon: -80.104, beach: true, verifyBeforeLaunch: true },
  "delray-beach": { id: "delray-beach", name: "Delray Beach", lat: 26.462, lon: -80.073, beach: true, verifyBeforeLaunch: true },
  "west-palm-beach": { id: "west-palm-beach", name: "West Palm Beach", lat: 26.715, lon: -80.053, beach: false, verifyBeforeLaunch: true },
};

export function isLocationId(value: unknown): value is LocationId {
  return typeof value === "string" && Object.hasOwn(LOCATIONS, value);
}

/** Returns the preset or undefined. Own-property check, so "__proto__" or "constructor" never match. */
export function getLocation(id: unknown): Location | undefined {
  return isLocationId(id) ? LOCATIONS[id] : undefined;
}
