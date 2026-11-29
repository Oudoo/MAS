import "dotenv/config";

// Integration tests always run against the dedicated test database.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://mas:mas_local_dev@localhost:5432/mas_test";
process.env.TZ = process.env.TZ ?? "UTC";
