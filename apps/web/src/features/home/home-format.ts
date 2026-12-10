/** The first word of a display name: "Good morning, Ale". */
export function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? '';
}
