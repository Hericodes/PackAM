-- Emergency site controls and Wahala Corner (memes).
--
-- Additive only: one enum and two new tables. No existing table, column or row is changed, so code from before
-- this migration keeps working, and the new code runs on a database without it (the site is then always open,
-- Wahala Corner is empty, and the admin pages explain).
--   * SiteStatus: one row ("default"): OPEN (normal, optional banner), ORDERS_PAUSED (browsing works, no payment
--     can start) or MAINTENANCE (students see a full-screen notice; staff can still sign in), plus the message.
--     Seeded OPEN with no message.
--   * Meme: the cards admins post on Wahala Corner: a teaser, the punchline shown when tapped, an optional photo
--     and an optional button to a PackAM page.
--
-- Explicit transaction: Prisma does not wrap a migration file in one. No foreign keys, so nothing else is locked.
--
-- Rollback: DROP TABLE "Meme"; DROP TABLE "SiteStatus"; DROP TYPE "SiteMode";
BEGIN;

SET LOCAL lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "SiteMode" AS ENUM ('OPEN', 'ORDERS_PAUSED', 'MAINTENANCE');

-- CreateTable
CREATE TABLE "SiteStatus" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "mode" "SiteMode" NOT NULL DEFAULT 'OPEN',
    "message" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteStatus_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SiteStatus_single_row_check" CHECK ("id" = 'default'),
    CONSTRAINT "SiteStatus_message_check" CHECK ("message" IS NULL OR char_length("message") BETWEEN 1 AND 300)
);

-- CreateTable
CREATE TABLE "Meme" (
    "id" TEXT NOT NULL,
    "teaser" TEXT NOT NULL,
    "punchline" TEXT NOT NULL,
    "imageUrl" TEXT,
    "ctaLabel" TEXT,
    "ctaHref" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Meme_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Meme_text_check" CHECK (char_length("teaser") BETWEEN 3 AND 140 AND char_length("punchline") BETWEEN 3 AND 400),
    -- The button goes to a PackAM page only.
    CONSTRAINT "Meme_cta_check" CHECK (("ctaLabel" IS NULL AND "ctaHref" IS NULL) OR ("ctaLabel" IS NOT NULL AND "ctaHref" LIKE '/%' AND "ctaHref" NOT LIKE '//%'))
);

-- CreateIndex
CREATE INDEX "Meme_published_createdAt_idx" ON "Meme"("published", "createdAt");

-- Seed: open, no message.
INSERT INTO "SiteStatus" ("id", "mode", "updatedAt") VALUES ('default', 'OPEN', CURRENT_TIMESTAMP);

COMMIT;
