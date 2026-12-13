import type { CSSProperties } from 'react';
import { GeneratedCover } from '@/components/verso/GeneratedCover';
import type { CoverTone } from '@/components/verso/types';
import { cn } from '@/lib/utils';

type SpineTone = CoverTone | 'cream';
type Spine = { title: string; tone: SpineTone };
type Face = { title: string; author: string; tone: CoverTone; face: true };

// Decoration: titles and authors are proper names and are not translated.
const SHELVES: readonly (readonly (Spine | Face)[])[] = [
  [
    { title: 'Middlemarch', tone: 'wine' },
    { title: 'Rayuela', tone: 'tobacco' },
    { title: 'Stoner', tone: 'cream' },
    { title: 'The Leopard', tone: 'forest' },
    { title: 'Gilead', tone: 'navy' },
    { title: 'Pedro Páramo', author: 'Juan Rulfo', tone: 'wine', face: true },
    { title: 'Ficciones', tone: 'oxblood' },
    { title: 'Austerlitz', tone: 'slate' },
    { title: 'The Waves', tone: 'cream' },
  ],
  [
    { title: 'Moby-Dick', tone: 'forest' },
    { title: 'Mrs Dalloway', tone: 'wine' },
    { title: 'Daniel Deronda', tone: 'tobacco' },
    { title: 'To the Lighthouse', tone: 'cream' },
    { title: 'The Remains of the Day', tone: 'navy' },
    { title: 'Orlando', tone: 'oxblood' },
    { title: 'Silas Marner', tone: 'tobacco' },
    { title: 'Persuasion', tone: 'cream' },
    { title: 'Bleak House', tone: 'wine' },
    { title: 'Emma', tone: 'forest' },
  ],
  [
    { title: 'Karamazov', tone: 'oxblood' },
    { title: 'The Rings of Saturn', tone: 'cream' },
    { title: 'Walden', tone: 'forest' },
    { title: 'El llano en llamas', tone: 'wine' },
    { title: 'Mrs Dalloway', author: 'Virginia Woolf', tone: 'forest', face: true },
    { title: 'Dubliners', tone: 'tobacco' },
    { title: 'Ulysses', tone: 'navy' },
    { title: 'Lolita', tone: 'cream' },
  ],
];

const SPINE_BG: Record<SpineTone, string> = {
  wine: 'bg-(--tag-wine)',
  tobacco: 'bg-(--tag-tobacco)',
  forest: 'bg-(--tag-forest)',
  navy: 'bg-(--tag-navy)',
  oxblood: 'bg-(--tag-oxblood)',
  slate: 'bg-(--tag-slate)',
  cream: 'bg-(--landing-spine-cream)',
};

/** Stable size per title, so the server and the client draw the same shelf. */
function hash(text: string): number {
  let value = 7;
  for (const char of text) value = (value * 131 + char.charCodeAt(0)) >>> 0;
  return value;
}

function BookSpine({ title, tone, leaning }: Spine & { leaning: boolean }) {
  const seed = hash(title);
  const light = tone === 'cream';
  const band = cn(
    'h-[3px] w-[70%] border-y',
    light ? 'border-(--tag-tobacco)' : 'border-(--landing-brass)/85',
  );

  return (
    <div
      className={cn(
        'flex h-(--spine-height) w-[calc(var(--spine-width)*0.62)] flex-none origin-bottom-left flex-col items-center justify-between rounded-t-(--radius-cover-spine) py-2.5 shadow-[inset_-3px_0_6px_rgb(0_0_0/0.28)] sm:w-(--spine-width)',
        SPINE_BG[tone],
        leaning && 'rotate-4',
      )}
      style={
        {
          '--spine-width': `${(seed % 14) + 24}px`,
          '--spine-height': `${78 + (seed % 20)}%`,
        } as CSSProperties
      }
    >
      <span className={band} />
      <span
        className={cn(
          'max-h-[70%] rotate-180 overflow-hidden font-serif text-[11px] whitespace-nowrap italic [writing-mode:vertical-rl] sm:text-sm',
          light ? 'text-(--tag-wine)' : 'text-(--landing-spine-ink)',
        )}
      >
        {title}
      </span>
      <span className={band} />
    </div>
  );
}

export function Bookshelf() {
  return (
    <div
      aria-hidden="true"
      className="min-w-0 rounded-t-(--radius-cover-open) border border-b-0 border-(--landing-case-border) bg-linear-to-b from-(--landing-case-top) to-(--landing-case-bottom) px-4 pt-7 shadow-[inset_0_30px_60px_rgb(0_0_0/0.35)] sm:px-7"
    >
      {SHELVES.map((books, shelf) => (
        <div key={shelf}>
          <div className="flex h-[130px] items-end gap-[3px] overflow-hidden px-1.5 sm:h-[170px]">
            {books.map((book, index) =>
              'face' in book ? (
                <div key={book.title} className="mx-2 w-[72px] flex-none sm:w-[100px]">
                  <GeneratedCover title={book.title} author={book.author} tone={book.tone} />
                </div>
              ) : (
                <BookSpine
                  key={book.title}
                  {...book}
                  leaning={index === books.length - 1 && hash(book.title) % 2 === 1}
                />
              ),
            )}
          </div>
          <div className="h-px bg-(--landing-brass)/85" />
          <div className="mb-[22px] h-3.5 bg-linear-to-b from-(--landing-wood-top) to-(--landing-wood-bottom) shadow-[0_10px_18px_rgb(0_0_0/0.4)] sm:mb-[30px]" />
        </div>
      ))}
    </div>
  );
}
