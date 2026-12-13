'use client';

import { useMutation } from '@tanstack/react-query';
import { EXPORT_FORMATS, type ExportFormat } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, ApiError } from '@/lib/api-client';
import { saveFile } from './save-file';

const LABELS = { csv: 'exportCsv', json: 'exportJson' } as const;

/** S13 Settings, Data section: download the library as CSV or JSON (SPEC 57). */
export function ExportLibrary() {
  const t = useTranslations('dataPage');

  return (
    <>
      <h3 className="mt-7 font-sans text-[15px] leading-normal font-medium">
        {t('exportHeading')}
      </h3>
      <p className="mt-1 mb-4 text-[13px] text-muted">{t('exportBody')}</p>
      <div className="flex flex-wrap gap-3">
        {EXPORT_FORMATS.map((format) => (
          <DownloadButton key={format} format={format} />
        ))}
      </div>
    </>
  );
}

function DownloadButton({ format }: { format: ExportFormat }) {
  const t = useTranslations('dataPage');
  const tCommon = useTranslations('common');
  const download = useMutation({
    mutationFn: () => api.download(`/api/v1/me/export?format=${format}`),
    onSuccess: ({ blob, filename }) => saveFile(blob, filename),
    onError: (error) => {
      const limited = error instanceof ApiError && error.code === 'RATE_LIMITED';
      toast.error(limited ? tCommon('rateLimited') : t('exportError'));
    },
  });

  return (
    <>
      <Button
        variant="secondary"
        // Not `disabled`: the button keeps the keyboard focus while the file is prepared.
        aria-disabled={download.isPending}
        className="aria-disabled:opacity-60"
        onClick={() => {
          if (!download.isPending) download.mutate();
        }}
      >
        {download.isPending ? t('exportPreparing') : t(LABELS[format])}
      </Button>
      {/* A changed button label is not announced; the region stays mounted so this is. */}
      <span role="status" className="sr-only">
        {download.isPending ? t('exportPreparing') : ''}
      </span>
    </>
  );
}
