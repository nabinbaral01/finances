-- Notices from Lekha are read up to this time (the notices live in Lekha's public."Notification").
ALTER TABLE "User" ADD COLUMN "notifSeenAt" TIMESTAMP(3);
