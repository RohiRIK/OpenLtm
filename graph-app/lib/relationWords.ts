/** How a link reads from each side: [this memory → the other, the other → this memory]. */
const WORDS: Record<string, readonly [string, string]> = {
  depends_on: ["Depends on", "Needed by"],
  supports: ["Supports", "Supported by"],
  refines: ["Adds detail to", "Explained further by"],
  contradicts: ["Conflicts with", "Conflicts with"],
  related_to: ["Related to", "Related to"],
  supersedes: ["Replaces", "Replaced by"],
};

export function relationWords(type: string, direction: string): string {
  const pair = WORDS[type];
  if (!pair) return capitalize(type.replaceAll("_", " "));
  return direction === "outgoing" ? pair[0] : pair[1];
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
