import { cn } from '@/lib/utils';

/** The first letter of the name, as in the avatar menu. */
const initialsOf = (name: string): string => (name.trim().charAt(0) || 'A').toUpperCase();

/** The photo of a reader, or their initial. Decorative: the name is always written beside it. */
export function ProfileAvatar({
  name,
  image,
  className,
}: {
  name: string;
  image: string | null;
  className?: string;
}) {
  const size = 'size-24 md:size-28';
  if (image) {
    return (
      <img
        src={image}
        alt=""
        className={cn(size, 'shrink-0 rounded-(--radius-round) object-cover', className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        size,
        'inline-flex shrink-0 items-center justify-center rounded-(--radius-round) bg-(--tag-tobacco) font-serif text-5xl leading-none text-[var(--cover-ink)]',
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
