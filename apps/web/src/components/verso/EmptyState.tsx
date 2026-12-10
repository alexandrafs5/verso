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
    <div className={cn('flex flex-col items-start gap-1.5 py-12 text-left md:py-16', className)}>
      <Heading className="text-[26px] leading-tight break-words">{heading}</Heading>
      <p className="text-[15px] break-words text-muted">{description}</p>
      {action ? (
        <Button className="mt-3" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
