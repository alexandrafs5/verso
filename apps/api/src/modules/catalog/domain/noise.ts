/**
 * Titles that are not the book the reader looks for (SPEC 62). Non-books are hidden, collections
 * are folded behind a button. Pure, no Nest or Prisma imports.
 */

export type NoiseVerdict = 'hidden' | 'folded' | 'keep';

const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Summaries and analyses need a marker: "A Summary of My Life" and "Analysis of Matter" stay. */
const HIDDEN = [
  /\bcolou?ring\s+books?\b|\bpara colorear\b|\blibro de colorear\b/,
  /\bstudy guide\b|\bguia de (?:estudio|lectura)\b/,
  /\bworkbook\b|\bcuaderno de (?:ejercicios|trabajo)\b/,
  /^(?:summary|resumen)(?:\s*[:&]|\s+(?:of|and|de|del|y)\b)/,
  // A dash counts only when spaced: "Self-Analysis" is a book.
  /(?:[:(]|\s[–-])\s*(?:a |an |un )?(?:summary|analysis|resumen|analisis)\b/,
  /\bsummary\s*(?:&|and)\s*analysis\b|\bresumen y analisis\b/,
  /^(?:an )?analysis of .+['’]s\s/,
];

const FOLDED =
  /\b(?:collection|collected (?:works|novels|stories)|complete (?:works|novels|collection)|box(?:ed)?\s*set|book\s+set|bundles?|omnibus|coleccion|obras completas|estuche)\b|\bbooks\s+\d+\s*[-–&]\s*\d+|\b\d+\s+books\b/;

/** A query that asks for one of these hides nothing. */
const ASKS_FOR_NOISE =
  /\b(?:colou?ring|colorear|summary|summaries|resumen|study guide|guia de (?:estudio|lectura)|workbook|cuaderno|analysis|analyses|analisis)\b/;

export function classifyTitle(title: string, query = ''): NoiseVerdict {
  const text = plain(title).trim();
  if (!ASKS_FOR_NOISE.test(plain(query)) && HIDDEN.some((pattern) => pattern.test(text))) {
    return 'hidden';
  }
  return FOLDED.test(text) ? 'folded' : 'keep';
}
