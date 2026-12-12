-- AlterTable
ALTER TABLE "users" ADD COLUMN     "language" VARCHAR(2);

-- 入れられる値を "en" / "ja" に限る(NULL = まだ選んでいない、は入れられる)。
-- schema.prisma には書けないので手で書き足した
ALTER TABLE "users" ADD CONSTRAINT "users_language_check" CHECK ("language" IN ('en', 'ja'));
