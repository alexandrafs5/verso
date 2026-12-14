const MAX_BP = 10_000;

/**
 * Reading progress (SPEC 25): basis points, plus the page when the edition has a page count.
 * Immutable. Without a page count it is percent-only. Pure: no Nest or Prisma imports.
 */
export class Progress {
  private constructor(
    readonly percentBp: number,
    readonly page: number | null,
    readonly pageCount: number | null,
  ) {}

  static fromPage(page: number, pageCount: number): Progress {
    if (!Number.isInteger(pageCount) || pageCount <= 0) {
      throw new RangeError('pageCount must be a positive integer');
    }
    if (!Number.isInteger(page) || page < 0 || page > pageCount) {
      throw new RangeError('page must be an integer between 0 and pageCount');
    }
    return new Progress(Math.round((page / pageCount) * MAX_BP), page, pageCount);
  }

  static fromPercent(percentBp: number, pageCount: number | null = null): Progress {
    if (!Number.isInteger(percentBp) || percentBp < 0 || percentBp > MAX_BP) {
      throw new RangeError('percentBp must be an integer between 0 and 10000');
    }
    if (pageCount === null) return new Progress(percentBp, null, null);
    if (!Number.isInteger(pageCount) || pageCount <= 0) {
      throw new RangeError('pageCount must be a positive integer');
    }
    return new Progress(percentBp, Math.round((percentBp / MAX_BP) * pageCount), pageCount);
  }

  toPercent(): number {
    return this.percentBp;
  }

  /** Edition change: keeps the place in the book (the percent) and recomputes the page. */
  convertTo(pageCount: number | null): Progress {
    return Progress.fromPercent(this.percentBp, pageCount);
  }

  /** Pages read since `previous`: null when either side has no page; never negative. */
  pagesSince(previous: Progress): number | null {
    if (this.page === null || previous.page === null) return null;
    return Math.max(0, this.page - previous.page);
  }
}
