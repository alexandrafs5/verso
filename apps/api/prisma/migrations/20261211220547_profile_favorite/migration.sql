-- CreateTable
CREATE TABLE "ProfileFavorite" (
    "userId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "workId" TEXT NOT NULL,

    CONSTRAINT "ProfileFavorite_pkey" PRIMARY KEY ("userId","position")
);

-- CreateIndex
CREATE INDEX "ProfileFavorite_workId_idx" ON "ProfileFavorite"("workId");

-- CreateIndex
CREATE UNIQUE INDEX "ProfileFavorite_userId_workId_key" ON "ProfileFavorite"("userId", "workId");

-- AddForeignKey
ALTER TABLE "ProfileFavorite" ADD CONSTRAINT "ProfileFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfileFavorite" ADD CONSTRAINT "ProfileFavorite_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Check constraint (hand-written; Prisma does not model it)
ALTER TABLE "ProfileFavorite" ADD CONSTRAINT "ProfileFavorite_position_check" CHECK ("position" BETWEEN 1 AND 4);
