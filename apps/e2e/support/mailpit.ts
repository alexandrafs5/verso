import { expect } from '@playwright/test';
import { MAILPIT_URL } from './env';

type Summary = { ID: string; Subject: string };

async function bodies(to: string): Promise<string[]> {
  const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
  const { messages } = (await res.json()) as { messages: Summary[] };
  return Promise.all(
    messages.map(async (m) => {
      const full = await fetch(`${MAILPIT_URL}/api/v1/message/${m.ID}`);
      return ((await full.json()) as { Text: string }).Text;
    }),
  );
}

/** First URL containing `pathPart` (for example "verify-email") in any email to `to`. */
export async function linkFromEmail(to: string, pathPart: string): Promise<string> {
  let url: string | undefined;
  await expect
    .poll(
      async () => {
        for (const text of await bodies(to)) {
          url = text.match(/https?:\/\/[^\s<>"')\]]+/g)?.find((u) => u.includes(pathPart));
          if (url) return true;
        }
        return false;
      },
      { message: `${pathPart} link emailed to ${to}`, timeout: 15_000 },
    )
    .toBe(true);
  return url as string;
}

export async function countEmails(to: string): Promise<number> {
  return (await bodies(to)).length;
}
