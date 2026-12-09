-- CreateTable
CREATE TABLE "ReadingSession" (
    "id" TEXT NOT NULL,
    "readingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "pageCount" INTEGER,
    "fromPage" INTEGER,
    "toPage" INTEGER,
    "fromPercentBp" INTEGER NOT NULL,
    "toPercentBp" INTEGER NOT NULL,
    "pagesRead" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReadingSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReadingSession_readingId_localDate_idx" ON "ReadingSession"("readingId", "localDate");

-- CreateIndex
CREATE INDEX "ReadingSession_userId_localDate_idx" ON "ReadingSession"("userId", "localDate");

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_readingId_fkey" FOREIGN KEY ("readingId") REFERENCES "Reading"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Check constraints (hand-written; Prisma does not model them)
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_percentBp_check" CHECK ("fromPercentBp" BETWEEN 0 AND 10000 AND "toPercentBp" BETWEEN 0 AND 10000);

ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_pages_check" CHECK (("fromPage" IS NULL OR "fromPage" >= 0) AND ("toPage" IS NULL OR "toPage" >= 0) AND ("pagesRead" IS NULL OR "pagesRead" >= 0));

ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_pageCount_check" CHECK ("pageCount" IS NULL OR "pageCount" > 0);
