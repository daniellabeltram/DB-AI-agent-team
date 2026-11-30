// Location presets (contract C-5). Pure data: no DOM, network or env access.
// All coordinates are flagged "verify before launch" (owner default). The forecast function only ever
// uses coordinates from this table, never from the request.

export const LOCATION_IDS = [
  "miami-beach",
  "key-biscayne",
  "coral-gables",
  "fort-lauderdale-beach",
  "delray-beach",
  "west-palm-beach",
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
  "miami-beach": { id: "miami-beach", name: "Miami Beach (South Pointe)", lat: 25.768, lon: -80.134, beach: true, verifyBeforeLaunch: true },
  "key-biscayne": { id: "key-biscayne", name: "Key Biscayne", lat: 25.691, lon: -80.163, beach: true, verifyBeforeLaunch: true },
  "coral-gables": { id: "coral-gables", name: "Coral Gables", lat: 25.722, lon: -80.268, beach: false, verifyBeforeLaunch: true },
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
