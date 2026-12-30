import { createHash } from 'crypto';
import type { PrismaClient } from '@prisma/client';

/**
 * Plugins keep their own data in their own tables. Each plugin gets a Postgres
 * schema of its own, `plugin_<id>` (non-alphanumerics → `_`), and ships SQL
 * migrations in its manifest:
 *
 *   migrations: [
 *     { id: '001_create_notes', sql: 'CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL)' },
 *   ]
 *
 * At startup, before Nest starts, every migration that hasn't run yet runs once,
 * in id order, each in its own transaction with `search_path` set to the
 * plugin's schema — so unqualified names land there and can never clash with
 * the core's tables (or another plugin's). What ran is recorded in
 * `plugin_migrations` with a checksum; editing a migration after it ran is
 * refused, like Prisma does. A failing migration only switches its plugin off.
 *
 * Several instances may start at once: a transaction-level advisory lock per
 * plugin makes the others wait and then find the work done (transaction locks
 * end with their transaction, so Prisma's pooled connections can't leak them).
 *
 * Prisma only looks at the `public` schema, so plugin schemas never show up as
 * drift in `prisma migrate diff`. Not a sandbox: plugins already run in-process
 * with full access (see plugin-permissions.ts).
 */
export interface PluginMigration {
  /** Unique, sortable id: runs in string order. e.g. "001_create_notes". */
  id: string;
  /** One or more SQL statements. Unqualified names go to the plugin's schema. */
  sql: string;
}

/** The Postgres schema holding a plugin's tables. */
export function pluginSchemaName(pluginId: string): string {
  return `plugin_${pluginId.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`.slice(0, 63);
}

/** Double-quoted identifier (schema names are generated, but quote anyway). */
export const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const checksum = (sql: string) => createHash('sha256').update(sql).digest('hex');

/** Problems with a manifest's migration list (empty = fine). Exported for tests. */
export function migrationProblems(migrations: unknown): string[] {
  if (migrations === undefined) return [];
  if (!Array.isArray(migrations)) return ['"migrations" must be a list'];
  const problems: string[] = [];
  const seen = new Set<string>();
  migrations.forEach((m: any, i) => {
    if (!m || typeof m.id !== 'string' || !ID.test(m.id)) problems.push(`migrations[${i}].id must be letters, digits, "_", "-" or "." (e.g. "001_create_notes")`);
    else if (seen.has(m.id)) problems.push(`migration "${m.id}" is listed twice`);
    else seen.add(m.id);
    if (!m || typeof m.sql !== 'string' || !m.sql.trim()) problems.push(`migrations[${i}].sql must be SQL text`);
  });
  return problems;
}

/**
 * Split SQL into statements on top-level semicolons. Prisma sends each call as
 * one prepared statement, which Postgres allows only one command in. Quotes
 * ('…', "…"), dollar-quoted bodies ($$…$$, $fn$…$fn$) and comments are kept
 * whole, so function bodies with semicolons inside survive. Exported for tests.
 */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  const n = sql.length;
  const push = (end: number) => {
    const stmt = sql.slice(start, end).trim();
    if (stmt && !/^(\s|--[^\n]*\n?|\/\*[\s\S]*?\*\/)*$/.test(stmt)) out.push(stmt);
  };
  while (i < n) {
    const c = sql[i];
    if (c === '-' && sql[i + 1] === '-') { const e = sql.indexOf('\n', i); i = e < 0 ? n : e + 1; continue; }
    if (c === '/' && sql[i + 1] === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n) { if (sql[j] === c) { if (sql[j + 1] === c) { j += 2; continue; } break; } j++; }
      i = j + 1; continue;
    }
    if (c === '$') {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
      if (tag) { const e = sql.indexOf(tag[0], i + tag[0].length); i = e < 0 ? n : e + tag[0].length; continue; }
    }
    if (c === ';') { push(i); start = i + 1; }
    i++;
  }
  push(n);
  return out;
}

/** A 64-bit key for pg_advisory_xact_lock, from the plugin id. */
const lockKey = (pluginId: string) => BigInt.asIntN(64, BigInt('0x' + createHash('sha256').update(`plugin-migrations:${pluginId}`).digest('hex').slice(0, 16)));

/**
 * Run a plugin's pending migrations. Resolves to the ids it applied; rejects
 * (with a message meant for the admin) when a migration fails or was changed
 * after it ran — what had already run stays.
 */
export async function runPluginMigrations(prisma: PrismaClient, pluginId: string, migrations: PluginMigration[] = []): Promise<string[]> {
  const problems = migrationProblems(migrations);
  if (problems.length) throw new Error(`Invalid migrations: ${problems.join('; ')}`);
  if (!migrations.length) return [];
  const schema = pluginSchemaName(pluginId);
  const ordered = [...migrations].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const applied: string[] = [];

  for (const m of ordered) {
    const sum = checksum(m.sql);
    const ran = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(${lockKey(pluginId)})`);
      const done = await tx.pluginMigration.findUnique({ where: { plugin_name: { plugin: pluginId, name: m.id } } });
      if (done) {
        if (done.checksum !== sum) {
          throw new Error(`Migration "${m.id}" was changed after it ran. Add a new migration instead of editing an old one.`);
        }
        return false;
      }
      await tx.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schema)}`);
      // public stays on the path, for extensions' functions and types (e.g. gen_random_uuid).
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO ${quoteIdent(schema)}, public`);
      try {
        for (const statement of splitSql(m.sql)) await tx.$executeRawUnsafe(statement);
      } catch (err: any) {
        throw new Error(`Migration "${m.id}" failed: ${err?.meta?.message || err?.message || err}`);
      }
      await tx.pluginMigration.create({ data: { plugin: pluginId, name: m.id, checksum: sum } });
      return true;
    }, { timeout: 120_000, maxWait: 60_000 });
    if (ran) applied.push(m.id);
  }
  return applied;
}

/** Remove a plugin's schema with all its tables, and forget its migrations. */
export async function dropPluginData(prisma: Pick<PrismaClient, '$executeRawUnsafe' | 'pluginMigration'>, pluginId: string): Promise<void> {
  await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${quoteIdent(pluginSchemaName(pluginId))} CASCADE`);
  await prisma.pluginMigration.deleteMany({ where: { plugin: pluginId } });
}
