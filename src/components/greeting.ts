// The signed-in name for the header greeting. Lives in the main bundle and imports nothing from src/auth/**: the lazy auth
// chunk calls setSignedInName (sessions are memory-only, so a reload signs out and the greeting is gone with it).
// The name is held as a plain string and only ever rendered as a text node.

let current: string | null = null;
const listeners = new Set<(name: string | null) => void>();

/** Set the name (trimmed; empty or non-string means none) or null to clear it. */
export function setSignedInName(name: string | null): void {
  const next = typeof name === "string" && name.trim() !== "" ? name.trim() : null;
  if (next === current) return;
  current = next;
  for (const fn of [...listeners]) fn(current);
}

export function getSignedInName(): string | null {
  return current;
}

/** Subscribe; returns an unsubscribe function. The listener is called on changes only. */
export function onSignedInNameChange(fn: (name: string | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
