-- Creates the separate test database used by `npm test` and `npm run test:e2e`,
-- and lets the demo user create Prisma's temporary shadow database for `prisma migrate dev`.
CREATE DATABASE IF NOT EXISTS mas_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON *.* TO 'mas'@'%';
FLUSH PRIVILEGES;
