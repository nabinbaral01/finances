-- Notices between Lekha and Jinsi Khata, and each Lekha user's "read up to" time.
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "refId" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Notification_audience_createdAt_idx" ON "Notification"("audience", "createdAt");
ALTER TABLE "User" ADD COLUMN "notifSeenAt" TIMESTAMP(3);
