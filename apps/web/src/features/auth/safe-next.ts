/**
 * The `next` value of the sign-in page, only when it is an in-app path. Anything else (another
 * site, a protocol-relative URL, a backslash trick, a scheme) is null, so it cannot be used as an
 * open redirect.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith('/')) return null;
  if (raw.startsWith('//') || raw.includes('\\')) return null;
  // Control characters and spaces could hide a different target in some browsers.
  for (let i = 0; i < raw.length; i += 1) {
    if (raw.charCodeAt(i) <= 0x20) return null;
  }
  return raw;
}
