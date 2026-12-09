import "dotenv/config";

// Integration tests always run against the dedicated test database.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "mysql://mas:mas_local_dev@localhost:3306/mas_test";
process.env.TZ = process.env.TZ ?? "UTC";
