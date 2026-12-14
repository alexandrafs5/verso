import { describe, expect, it } from 'vitest';
import { classifyTitle } from './noise';

describe('classifyTitle', () => {
  it.each([
    'The Great Gatsby Coloring Book',
    'The Great Gatsby: A Colouring Book',
    'El gran Gatsby para colorear',
    'Study Guide: The Great Gatsby',
    'Guía de lectura de El gran Gatsby',
    'The Great Gatsby Workbook',
    'Summary of The Great Gatsby',
    'Summary & Analysis of The Great Gatsby',
    'The Great Gatsby: Summary and Analysis',
    'The Great Gatsby (SparkNotes summary and analysis)',
    'Resumen de El gran Gatsby',
    "An Analysis of F. Scott Fitzgerald's The Great Gatsby",
  ])('hides %s', (title) => {
    expect(classifyTitle(title)).toBe('hidden');
  });

  it.each([
    'The Great Gatsby Collection',
    'F. Scott Fitzgerald Boxed Set',
    'Harry Potter Box Set',
    'The Gatsby Omnibus',
    'Obras completas',
    'Colección Gatsby',
    'Dune Books 1-3',
  ])('folds %s', (title) => {
    expect(classifyTitle(title)).toBe('folded');
  });

  it.each([
    'The Great Gatsby',
    'A Summary of My Life',
    'Analysis of Matter',
    'The Analysis of Mind',
    'The Collector',
    'The Colouring of Pigeons',
    'Protective Coloring',
    'Self-Analysis',
    'An Outline of Psycho-Analysis',
    'The Way of Kings (The Stormlight Archive, Book 1)',
    'Gran Gatsby',
  ])('keeps %s', (title) => {
    expect(classifyTitle(title)).toBe('keep');
  });

  it('hides nothing when the query asks for that kind of book', () => {
    const title = 'The Great Gatsby Coloring Book';
    expect(classifyTitle(title, 'gatsby coloring')).toBe('keep');
    expect(classifyTitle(title, 'gatsby')).toBe('hidden');
    expect(classifyTitle('Summary of Dune', 'resumen dune')).toBe('keep');
  });
});
