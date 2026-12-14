import { TAG_COLORS, type TagColor } from '@verso/shared';

/** The color the fewest tags use. A tie takes the first one of the palette. */
export function nextTagColor(tags: readonly { color: TagColor }[]): TagColor {
  const uses = (color: TagColor) => tags.filter((tag) => tag.color === color).length;
  return TAG_COLORS.reduce<TagColor>(
    (best, color) => (uses(color) < uses(best) ? color : best),
    TAG_COLORS[0],
  );
}
