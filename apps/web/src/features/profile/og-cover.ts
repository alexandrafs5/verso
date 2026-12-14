/** Time and size limits keep a slow or huge cover from stalling a shared link. */
export const COVER_TIMEOUT_MS = 3000;
export const COVER_MAX_BYTES = 2_000_000;

const FORMATS = new Set(['image/jpeg', 'image/png', 'image/gif']);

/**
 * The cover as a data URI, or null on any problem (timeout, bad status, a format the renderer
 * cannot draw, too big). The card then draws a plain tile, so one dead URL never breaks the image.
 */
export async function inlineCover(url: string | null): Promise<string | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(COVER_TIMEOUT_MS) });
    if (!response.ok) return null;
    const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '';
    if (!FORMATS.has(type)) return null;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > COVER_MAX_BYTES) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  } catch {
    return null;
  }
}
