import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@/generated/prisma/client";

export const DEFAULT_DATABASE_URL = "mysql://mas:mas_local_dev@localhost:3306/mas_demo";

/** Pool settings for a mysql:// or mariadb:// URL (MariaDB and MySQL 8 both work). */
export function poolConfigFromUrl(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "mysql:" && parsed.protocol !== "mariadb:") {
    throw new Error(`DATABASE_URL must start with mysql:// or mariadb:// (got ${parsed.protocol}//).`);
  }
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    // Shared hosting caps connections per database user; a small pool is plenty for this app.
    connectionLimit: Number(parsed.searchParams.get("connection_limit") ?? 5),
    // MySQL 8 accounts using caching_sha2_password over a non-TLS local socket.
    allowPublicKeyRetrieval: true,
  };
}

export function createPrismaClient(url: string = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL): PrismaClient {
  return new PrismaClient({ adapter: new PrismaMariaDb(poolConfigFromUrl(url)) });
}

const globalForPrisma = globalThis as unknown as { __masPrisma?: PrismaClient };

/** Shared client; reused across hot reloads in development. */
export const db: PrismaClient = globalForPrisma.__masPrisma ?? createPrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.__masPrisma = db;

export type Db = PrismaClient;
export type { Prisma } from "@/generated/prisma/client";
