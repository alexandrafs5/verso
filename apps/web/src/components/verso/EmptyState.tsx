import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  heading: string;
  description: string;
  /** `href` when the action goes somewhere: it renders a link. */
  action?: { label: string } & ({ onClick: () => void } | { href: string });
  /** `h1` on a page of its own, `h3` under a section that already has its own `h2`. */
  headingLevel?: 'h1' | 'h2' | 'h3';
  className?: string;
};

// Text only, no illustration (DESIGN.md).
export function EmptyState({
  heading,
  description,
  action,
  headingLevel: Heading = 'h2',
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-[600px] flex-col items-center gap-1.5 px-4 py-12 text-center md:py-16',
        className,
      )}
    >
      <Heading className="text-[26px] leading-tight break-words">{heading}</Heading>
      <p className="text-[15px] break-words text-muted">{description}</p>
      {action ? (
        'href' in action ? (
          <Button asChild className="mt-3">
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ) : (
          <Button className="mt-3" onClick={action.onClick}>
            {action.label}
          </Button>
        )
      ) : null}
    </div>
  );
}
