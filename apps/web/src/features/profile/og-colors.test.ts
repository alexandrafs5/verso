import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OG_COLORS } from './og-colors';

// The first rule of tokens.css is the light palette (`:root, :root[data-theme='light']`).
const css = readFileSync(path.resolve(import.meta.dirname, '../../styles/tokens.css'), 'utf8');
const light = css.slice(css.indexOf(":root[data-theme='light']"));
const lightBlock = light.slice(0, light.indexOf('}'));

describe('OG_COLORS', () => {
  it.each(Object.entries(OG_COLORS))('%s matches the light token', (token, hex) => {
    const match = new RegExp(`${token}:\\s*(#[0-9a-fA-F]{3,8})`).exec(lightBlock);
    expect(match?.[1]?.toLowerCase()).toBe(hex);
  });
});
