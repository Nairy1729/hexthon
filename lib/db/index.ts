import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

const globalForDb = globalThis as unknown as {
  verdictSql?: ReturnType<typeof postgres>;
};

export const sqlClient =
  globalForDb.verdictSql ?? postgres(databaseUrl, { max: 10 });

if (process.env.NODE_ENV !== "production") {
  globalForDb.verdictSql = sqlClient;
}

export const db = drizzle(sqlClient, { schema });

/** The transaction handle passed to db.transaction callbacks. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
