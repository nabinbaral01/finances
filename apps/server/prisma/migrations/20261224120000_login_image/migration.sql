-- The photo on the login page (e.g. पाथीभरा माता), set by the main admin. Shown before sign-in, so it is public.
ALTER TABLE "Organization" ADD COLUMN "loginImage" TEXT;
