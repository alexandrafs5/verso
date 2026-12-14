import { OG_COLORS } from './og-colors';

export const OG_SIZE = { width: 1200, height: 630 } as const;

export type OgCover = { title: string; src: string | null };

export type OgCardProps = {
  wordmark: string;
  /** Empty for the plain wordmark card (unknown or unavailable profile). */
  name: string;
  handle: string;
  /** Null hides the line (private profiles). */
  booksLine: string | null;
  covers: OgCover[];
};

const C = OG_COLORS;
const COVER_W = 150;
const COVER_H = 225;

function Cover({ cover }: { cover: OgCover }) {
  const frame = {
    width: COVER_W,
    height: COVER_H,
    borderRadius: 6,
    border: `2px solid ${C['--border']}`,
  } as const;
  if (cover.src) {
    return <img src={cover.src} alt="" width={COVER_W} height={COVER_H} style={frame} />;
  }
  return (
    <div
      style={{
        ...frame,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
        textAlign: 'center',
        fontSize: 20,
        color: C['--on-accent'],
        background: C['--accent'],
      }}
    >
      {cover.title.slice(0, 48)}
    </div>
  );
}

/** The cover-style card of a shared profile link (SPEC 46). Always light: it is an image. */
export function OgCard({ wordmark, name, handle, booksLine, covers }: OgCardProps) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: C['--background'],
        color: C['--text-primary'],
      }}
    >
      <div style={{ display: 'flex', height: 12, background: C['--brass'] }} />
      <div
        style={{
          display: 'flex',
          flex: 1,
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px 72px 64px',
        }}
      >
        <div style={{ display: 'flex', fontSize: 44, color: C['--accent'], fontStyle: 'italic' }}>
          {wordmark}
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 560 }}>
            {name ? (
              <div style={{ display: 'flex', fontSize: 72, lineHeight: 1.1, fontWeight: 700 }}>
                {name.slice(0, 40)}
              </div>
            ) : null}
            {handle ? (
              <div
                style={{
                  display: 'flex',
                  fontSize: 36,
                  marginTop: 12,
                  color: C['--text-secondary'],
                }}
              >
                {handle}
              </div>
            ) : null}
            {booksLine ? (
              <div style={{ display: 'flex', fontSize: 30, marginTop: 28, color: C['--accent'] }}>
                {booksLine}
              </div>
            ) : null}
          </div>
          {covers.length > 0 ? (
            <div style={{ display: 'flex', gap: 20 }}>
              {covers.map((cover, index) => (
                <Cover key={index} cover={cover} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
