// Normalizes arbitrary input casing ("john smith", "JOHN SMITH") into
// Title Case for display, without touching what's actually stored —
// applied wherever a musician's name is rendered. A simple per-word
// first-letter-up/rest-down rule; it won't preserve an intentional
// inner capital (e.g. "McDonald" -> "Mcdonald"), which is the
// deliberate trade-off for a single consistent rule everywhere.
export function properCase(value: string): string {
  return value
    .split(" ")
    .map((word) => (word.length === 0 ? word : word[0].toUpperCase() + word.slice(1).toLowerCase()))
    .join(" ");
}
