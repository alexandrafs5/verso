import {
  type CreateManualBookInput,
  createManualBookSchema,
  MANUAL_COVER_MAX_BYTES,
  MANUAL_COVER_TYPES,
} from '@verso/shared';

/** The values of the S14 form: every input is text until `buildManualBookInput` reads it. */
export type ManualBookFormValues = {
  title: string;
  authors: { value: string }[];
  pageCount: string;
  isbn: string;
  publisher: string;
  year: string;
  language: string;
  description: string;
  genres: string[];
  seriesName: string;
  seriesPosition: string;
};

export const EMPTY_FORM: ManualBookFormValues = {
  title: '',
  authors: [{ value: '' }],
  pageCount: '',
  isbn: '',
  publisher: '',
  year: '',
  language: '',
  description: '',
  genres: [],
  seriesName: '',
  seriesPosition: '',
};

/** Form fields an error can sit on. */
export type ManualBookField =
  | 'title'
  | 'authors'
  | 'pageCount'
  | 'isbn'
  | 'publisher'
  | 'year'
  | 'language'
  | 'description'
  | 'genres'
  | 'seriesName'
  | 'seriesPosition';

const FIELD_OF_KEY: Record<string, ManualBookField> = {
  title: 'title',
  authors: 'authors',
  pageCount: 'pageCount',
  isbn: 'isbn',
  publisher: 'publisher',
  year: 'year',
  language: 'language',
  description: 'description',
  genres: 'genres',
};

/** A whole number from text, or NaN when it is blank or not a whole number. */
const wholeNumber = (text: string): number => (/^\d+$/.test(text) ? Number(text) : Number.NaN);

export type BuildResult =
  | { ok: true; input: CreateManualBookInput }
  | { ok: false; errors: Partial<Record<ManualBookField, true>> };

/**
 * Turns the form text into the API body and checks it with the shared schema. Blank fields are
 * left out. `now` bounds the year the same way the API does (next year at most).
 */
export function buildManualBookInput(values: ManualBookFormValues, now: Date): BuildResult {
  const errors: Partial<Record<ManualBookField, true>> = {};
  const text = (value: string): string | undefined => {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  };
  const optionalNumber = (value: string, field: ManualBookField): number | undefined => {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const number = wholeNumber(trimmed);
    if (Number.isNaN(number)) errors[field] = true;
    return number;
  };

  const pageCount = optionalNumber(values.pageCount, 'pageCount');
  const year = optionalNumber(values.year, 'year');
  if (year !== undefined && year > now.getFullYear() + 1) errors.year = true;

  let position: number | undefined;
  const positionText = values.seriesPosition.trim().replace(',', '.');
  if (positionText !== '') {
    position = /^\d+(\.\d+)?$/.test(positionText) ? Number(positionText) : Number.NaN;
    if (Number.isNaN(position)) errors.seriesPosition = true;
  }
  const seriesName = text(values.seriesName);
  if (seriesName === undefined && positionText !== '') errors.seriesName = true;

  const authors = values.authors.map((author) => author.value.trim()).filter((name) => name !== '');
  const candidate = {
    title: values.title,
    authors,
    pageCount,
    isbn: text(values.isbn),
    publisher: text(values.publisher),
    year,
    language: text(values.language),
    description: text(values.description),
    genres: values.genres.length > 0 ? values.genres : undefined,
    series: seriesName === undefined ? undefined : { name: seriesName, position },
  };

  const parsed = createManualBookSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? '');
      if (key === 'series')
        errors[issue.path[1] === 'position' ? 'seriesPosition' : 'seriesName'] = true;
      else if (FIELD_OF_KEY[key]) errors[FIELD_OF_KEY[key]] = true;
    }
  }
  if (Object.keys(errors).length > 0 || !parsed.success) return { ok: false, errors };
  return { ok: true, input: parsed.data };
}

export type CoverProblem = 'type' | 'size';

/** Checks a chosen cover file before any upload. Null means it is fine. */
export function coverProblem(file: { type: string; size: number }): CoverProblem | null {
  if (!(MANUAL_COVER_TYPES as readonly string[]).includes(file.type)) return 'type';
  if (file.size > MANUAL_COVER_MAX_BYTES || file.size <= 0) return 'size';
  return null;
}
