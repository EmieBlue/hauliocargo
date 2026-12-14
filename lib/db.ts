import "server-only";
import { neon } from "@neondatabase/serverless";

/**
 * Shared Neon Postgres client — server-only. `DATABASE_URL` carries a real
 * password; the `server-only` import makes bundling this into client code a
 * build error instead of a leaked secret.
 *
 * Plain tagged-template SQL, not an ORM — matches neon/schema.sql's own
 * style, and is one fewer new concept while the app is mid-migration off
 * Supabase.
 */
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

export const sql = neon(connectionString);
