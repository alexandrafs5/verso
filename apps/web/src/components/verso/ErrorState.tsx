import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ErrorStateProps = {
  /** What happened. */
  heading: string;
  /** What to do next. */
  description: string;
  retryLabel: string;
  onRetry: () => void;
  className?: string;
};

export function ErrorState({
  heading,
  description,
  retryLabel,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'mx-auto flex w-full max-w-[600px] flex-col items-center gap-1.5 px-4 py-12 text-center md:py-16',
        className,
      )}
    >
      <h2 className="text-[26px] leading-tight break-words">{heading}</h2>
      <p className="text-[15px] break-words text-muted">{description}</p>
      <Button variant="secondary" className="mt-3" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  );
}
