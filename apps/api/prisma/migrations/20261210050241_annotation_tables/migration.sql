-- CreateEnum
CREATE TYPE "AnnotationType" AS ENUM ('HIGHLIGHT', 'BOOKMARK');

-- CreateTable
CREATE TABLE "Annotation" (
    "id" TEXT NOT NULL,
    "userBookId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "AnnotationType" NOT NULL,
    "page" INTEGER,
    "percentBp" INTEGER,
    "text" TEXT,
    "visibility" "InheritableVisibility" NOT NULL DEFAULT 'INHERIT',
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Annotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Note" (
    "id" TEXT NOT NULL,
    "annotationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "visibility" "InheritableVisibility" NOT NULL DEFAULT 'INHERIT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Annotation_userBookId_page_idx" ON "Annotation"("userBookId", "page");

-- CreateIndex
CREATE INDEX "Annotation_userId_idx" ON "Annotation"("userId");

-- CreateIndex
CREATE INDEX "Note_annotationId_idx" ON "Note"("annotationId");

-- CreateIndex
CREATE INDEX "Note_userId_idx" ON "Note"("userId");

-- AddForeignKey
ALTER TABLE "Annotation" ADD CONSTRAINT "Annotation_userBookId_fkey" FOREIGN KEY ("userBookId") REFERENCES "UserBook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Annotation" ADD CONSTRAINT "Annotation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_annotationId_fkey" FOREIGN KEY ("annotationId") REFERENCES "Annotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Check constraints (hand-written; Prisma does not model them)
ALTER TABLE "Annotation" ADD CONSTRAINT "Annotation_position_check" CHECK ("page" IS NOT NULL OR "percentBp" IS NOT NULL);

ALTER TABLE "Annotation" ADD CONSTRAINT "Annotation_page_check" CHECK ("page" IS NULL OR "page" >= 0);

ALTER TABLE "Annotation" ADD CONSTRAINT "Annotation_percentBp_check" CHECK ("percentBp" IS NULL OR "percentBp" BETWEEN 0 AND 10000);

ALTER TABLE "Annotation" ADD CONSTRAINT "Annotation_text_check" CHECK (("type" = 'HIGHLIGHT' AND "text" IS NOT NULL AND "text" ~ '\S') OR ("type" = 'BOOKMARK' AND "text" IS NULL));

ALTER TABLE "Note" ADD CONSTRAINT "Note_body_check" CHECK ("body" ~ '\S');
