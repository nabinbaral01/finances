-- लेखा एडमिन: full control of the Lekha system only (no Jinsi Khata, no user management).
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'LEKHA_ADMIN';
