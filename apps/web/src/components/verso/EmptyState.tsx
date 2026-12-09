import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  heading: string;
  description: string;
  action?: { label: string; onClick: () => void };
  /** `h3` under a section that already has its own `h2`. */
  headingLevel?: 'h2' | 'h3';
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
        'mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-12 text-center',
        className,
      )}
    >
      <Heading className="break-words">{heading}</Heading>
      <p className="break-words text-muted">{description}</p>
      {action ? (
        <Button className="mt-2" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
