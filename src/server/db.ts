import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export const DEFAULT_DATABASE_URL = "postgresql://mas:mas_local_dev@localhost:5432/mas_demo";

export function createPrismaClient(url: string = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

const globalForPrisma = globalThis as unknown as { __masPrisma?: PrismaClient };

/** Shared client; reused across hot reloads in development. */
export const db: PrismaClient = globalForPrisma.__masPrisma ?? createPrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.__masPrisma = db;

export type Db = PrismaClient;
export type { Prisma } from "@/generated/prisma/client";
