'use client';

import {
  BOOK_STATUSES,
  type BookStatus,
  type ImportJobDto,
  type ShelfTargetDto,
  TAG_COLORS,
  type TagColor,
} from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TagDot } from '@/components/verso';
import { cn } from '@/lib/utils';
import { useSaveMapping } from './use-import';

const TAG_VALUE = 'TAG';

type MappingStepProps = { job: ImportJobDto; onBack: () => void };

export function MappingStep({ job, onBack }: MappingStepProps) {
  const t = useTranslations('importPage.mapping');
  const save = useSaveMapping(job.id);
  const [targets, setTargets] = useState<Record<string, ShelfTargetDto>>(() =>
    Object.fromEntries(job.shelves.map((shelf) => [shelf.key, shelf.target])),
  );
  const set = (key: string, target: ShelfTargetDto) =>
    setTargets((current) => ({ ...current, [key]: target }));

  return (
    <>
      <p className="mt-6 text-sm tabular-nums">
        {t('summary', { books: job.totalRows, shelves: job.shelves.length })}
      </p>
      <ul className="mt-3 border-t border-border">
        {job.shelves.map((shelf) => (
          <ShelfRow
            key={shelf.key}
            name={shelf.name}
            count={shelf.count}
            exclusive={shelf.exclusive}
            target={targets[shelf.key] ?? shelf.target}
            onChange={(target) => set(shelf.key, target)}
          />
        ))}
      </ul>
      <p className="mt-4 text-[13px] text-muted">{t('note')}</p>
      {save.isError ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {t('failed')}
        </p>
      ) : null}
      <div className="mt-7 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onBack} disabled={save.isPending}>
          {t('back')}
        </Button>
        {/* aria-disabled keeps keyboard focus while the request runs. */}
        <Button
          aria-disabled={save.isPending}
          onClick={() => {
            if (!save.isPending) save.mutate({ mapping: targets });
          }}
        >
          {save.isPending ? t('starting') : t('start')}
        </Button>
      </div>
    </>
  );
}

type ShelfRowProps = {
  name: string;
  count: number;
  exclusive: boolean;
  target: ShelfTargetDto;
  onChange: (target: ShelfTargetDto) => void;
};

function ShelfRow({ name, count, exclusive, target, onChange }: ShelfRowProps) {
  const t = useTranslations('importPage.mapping');
  const tStatus = useTranslations('status');
  const value = target.kind === 'TAG' ? TAG_VALUE : target.status;

  return (
    <li className="border-b border-border py-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium break-words">{name}</p>
          <p className="text-[13px] text-muted tabular-nums">
            {[t('books', { count }), exclusive ? t('exclusive') : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Select
          value={value}
          onValueChange={(next) =>
            onChange(
              next === TAG_VALUE ? { kind: 'TAG' } : { kind: 'STATUS', status: next as BookStatus },
            )
          }
        >
          <SelectTrigger aria-label={t('selectLabel', { shelf: name })} className="md:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BOOK_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {tStatus(status)}
              </SelectItem>
            ))}
            <SelectItem value={TAG_VALUE}>{t('tag')}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {target.kind === 'TAG' ? (
        <TagColorPicker
          label={t('colorLabel', { shelf: name })}
          value={target.color ?? 'SLATE'}
          onChange={(color) => onChange({ kind: 'TAG', color })}
        />
      ) : null}
    </li>
  );
}

type TagColorPickerProps = {
  label: string;
  value: TagColor;
  onChange: (color: TagColor) => void;
};

/** Native radios, so the arrows work and nothing moves the focus when a row appears. */
function TagColorPicker({ label, value, onChange }: TagColorPickerProps) {
  const t = useTranslations('tagsPage.colors');
  const name = useId();
  return (
    <fieldset className="mt-3 flex flex-wrap gap-1 md:justify-end">
      <legend className="sr-only">{label}</legend>
      {TAG_COLORS.map((color) => (
        <label
          key={color}
          className={cn(
            'inline-flex size-11 cursor-pointer items-center justify-center rounded-(--radius-round) border-2 md:pointer-fine:size-9',
            color === value ? 'border-foreground' : 'border-transparent hover:border-border',
            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
          )}
        >
          <input
            type="radio"
            className="sr-only"
            name={name}
            aria-label={t(color)}
            checked={color === value}
            onChange={() => onChange(color)}
          />
          <TagDot color={color} className="size-6" />
        </label>
      ))}
    </fieldset>
  );
}
