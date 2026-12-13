'use client';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDownIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { BOOK_STATUS_ORDER, type BookStatus } from './types';

/** The dot of each status: reading wine, read green, want to read tobacco, abandoned grey. */
const DOT: Record<BookStatus, string> = {
  READING: 'bg-accent',
  READ: 'bg-success',
  WANT_TO_READ: 'bg-tobacco',
  ABANDONED: 'bg-muted',
};

type StatusDropdownProps = {
  status: BookStatus;
  /** Translated label per status, supplied by the caller. */
  options: Record<BookStatus, string>;
  onChange: (status: BookStatus) => void;
  disabled?: boolean;
  /** A change is on its way. */
  busy?: boolean;
  /** Smaller button, for rows of a list. */
  compact?: boolean;
  className?: string;
};

export function StatusDropdown({
  status,
  options,
  onChange,
  disabled = false,
  busy = false,
  compact = false,
  className,
}: StatusDropdownProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          variant="secondary"
          className={cn(
            compact &&
              'md:pointer-fine:h-8 md:gap-1.5 md:rounded-(--radius-chip) md:px-2.5 md:text-[13px]',
            className,
          )}
          aria-busy={busy}
        >
          <span aria-hidden="true" className={cn('size-2 rounded-full', DOT[status])} />
          {options[status]}
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={status}
          onValueChange={(next) => onChange(next as BookStatus)}
        >
          {BOOK_STATUS_ORDER.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <span
                aria-hidden="true"
                className={cn('mr-2.5 inline-block size-2 rounded-full', DOT[value])}
              />
              {options[value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
