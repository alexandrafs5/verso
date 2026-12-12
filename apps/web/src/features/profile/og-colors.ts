/**
 * The light tokens the Open Graph card paints with (SPEC 46).
 *
 * This is the one place raw hex is allowed: an image renderer cannot read CSS variables. Each
 * value mirrors a token in `styles/tokens.css`, and `og-colors.test.ts` fails when they drift.
 */
export const OG_COLORS = {
  '--background': '#f3ecdf',
  '--surface': '#faf6ee',
  '--surface-raised': '#fffdf8',
  '--text-primary': '#1e1a17',
  '--text-secondary': '#5e554c',
  '--border': '#e2d8c6',
  '--accent': '#5c1a24',
  '--on-accent': '#faf6ee',
  '--brass': '#b08d57',
} as const;
