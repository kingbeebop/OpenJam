// Owner tokens are the whole "auth" model for this app: whoever has the
// token for a jam's slug can manage it. We persist them per-slug in
// localStorage so a browser that created (or was handed) a manage link
// stays "logged in" to that jam.
const keyFor = (slug: string) => `openjam:ownerToken:${slug}`;

export function getOwnerToken(slug: string): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(keyFor(slug));
}

export function setOwnerToken(slug: string, token: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(keyFor(slug), token);
}

export function clearOwnerToken(slug: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(keyFor(slug));
}
