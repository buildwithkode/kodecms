import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanDatabase, registerAdmin } from './helpers';
import { makeKey, pluginZip } from './plugin-fixture';
import { env } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Plugin-owned tables through the real app: an uploaded plugin ships a
 * migration, gets its own schema at startup, reads and writes it with ctx.db,
 * and its data survives restarts and updates until it is deleted with dropData.
 */
describe('Plugin database tables (e2e)', () => {
  jest.setTimeout(180_000);
  let app: INestApplication;
  let token: string;
  const publisher = makeKey();
  const saved = { mode: env.PLUGIN_UPLOADS, keys: env.PLUGIN_TRUSTED_KEYS, dir: process.env.PLUGINS_DIR };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'np-e2e-plugin-db-'));
  const ID = 'notes';
  const SCHEMA = 'plugin_notes';
  const CREATE = { id: '001_create_notes', sql: 'CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL); CREATE INDEX notes_body ON notes (body);' };

  const http = () => request(app.getHttpServer());
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  const upload = (zip: Buffer) =>
    auth(http().post('/api/plugins/packages')).attach('file', zip, { filename: 'plugin.zip', contentType: 'application/zip' });
  const zip = (version: string, migrations: any[], permissions = ['entries:read', 'entries:write', 'database']) =>
    pluginZip({ id: ID, version, permissions, signWith: publisher.privateKey, notes: true, codeManifest: { migrations } });
  const plugin = async () => (await auth(http().get('/api/plugins')).expect(200)).body.plugins.find((p: any) => p.id === ID);
  const restart = async () => {
    await app.close();
    app = await createTestApp({ reloadPlugins: true });
  };
  const schemaExists = async () =>
    (await app.get(PrismaService).$queryRawUnsafe<any[]>(`SELECT 1 FROM information_schema.schemata WHERE schema_name = $1`, SCHEMA)).length > 0;
  const tableIn = async (schema: string, table: string) =>
    (await app.get(PrismaService).$queryRawUnsafe<any[]>(`SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name = $2`, schema, table)).length > 0;

  beforeAll(async () => {
    process.env.PLUGINS_DIR = dir;
    (env as any).PLUGIN_UPLOADS = 'signed';
    (env as any).PLUGIN_TRUSTED_KEYS = publisher.pub;
    app = await createTestApp();
    await cleanDatabase(app);
    const prisma = app.get(PrismaService);
    await prisma.installedPlugin.deleteMany({ where: { id: ID } });
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await prisma.pluginMigration.deleteMany({ where: { plugin: ID } });
    token = await registerAdmin(app);
  });

  afterAll(async () => {
    const prisma = app.get(PrismaService);
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await prisma.pluginMigration.deleteMany({ where: { plugin: ID } });
    await cleanDatabase(app);
    await app.close();
    (env as any).PLUGIN_UPLOADS = saved.mode;
    (env as any).PLUGIN_TRUSTED_KEYS = saved.keys;
    if (saved.dir === undefined) delete process.env.PLUGINS_DIR;
    else process.env.PLUGINS_DIR = saved.dir;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('runs the migration at startup, in the plugin\'s own schema, and ctx.db reads and writes it', async () => {
    await upload(zip('1.0.0', [CREATE])).expect(201);
    await restart();
    expect(await tableIn(SCHEMA, 'notes')).toBe(true);
    expect(await tableIn('public', 'notes')).toBe(false); // never next to the core's tables
    const ran = await app.get(PrismaService).pluginMigration.findMany({ where: { plugin: ID } });
    expect(ran.map((m) => m.name)).toEqual(['001_create_notes']);

    await auth(http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: true }).expect(200);
    await http().post(`/api/plug-${ID}/notes`).send({ body: 'first; with a semicolon' }).expect(201);
    await http().post(`/api/plug-${ID}/notes`).send({ body: "it's quoted" }).expect(201);
    const notes = (await http().get(`/api/plug-${ID}/notes`).expect(200)).body;
    expect(notes.map((n: any) => n.body)).toEqual(['first; with a semicolon', "it's quoted"]);
  });

  it('does not run a migration twice; data survives a restart', async () => {
    await restart();
    const ran = await app.get(PrismaService).pluginMigration.findMany({ where: { plugin: ID } });
    expect(ran).toHaveLength(1);
    expect((await http().get(`/api/plug-${ID}/notes`).expect(200)).body).toHaveLength(2);
  });

  it('an update runs only its new migration and keeps the data', async () => {
    await auth(http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: false }).expect(200);
    await upload(zip('1.1.0', [CREATE, { id: '002_add_pinned', sql: 'ALTER TABLE notes ADD COLUMN pinned boolean NOT NULL DEFAULT false' }])).expect(201);
    await restart();
    const ran = await app.get(PrismaService).pluginMigration.findMany({ where: { plugin: ID }, orderBy: { name: 'asc' } });
    expect(ran.map((m) => m.name)).toEqual(['001_create_notes', '002_add_pinned']);
    const cols = await app.get(PrismaService).$queryRawUnsafe<any[]>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'notes' ORDER BY ordinal_position`, SCHEMA);
    expect(cols.map((c) => c.column_name)).toEqual(['id', 'body', 'pinned']);
    await auth(http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: true }).expect(200);
    expect((await http().get(`/api/plug-${ID}/notes`).expect(200)).body).toHaveLength(2);
  });

  it('a migration edited after it ran switches the plugin off with the reason; the others still start', async () => {
    await auth(http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: false }).expect(200);
    await upload(zip('1.2.0', [{ ...CREATE, sql: CREATE.sql + ' -- edited' }])).expect(201);
    await restart();
    const p = await plugin();
    expect(p.loadError).toMatch(/was changed after it ran/);
    await auth(http().get('/api/health')).expect(200); // the app itself is fine
    expect(await tableIn(SCHEMA, 'notes')).toBe(true); // nothing was dropped
  });

  it('a failing migration switches the plugin off and leaves no half-done work', async () => {
    await upload(zip('1.3.0', [CREATE, { id: '003_broken', sql: 'CREATE TABLE half_done (id int); SELECT * FROM no_such_table;' }])).expect(201);
    await restart();
    expect((await plugin()).loadError).toMatch(/Migration "003_broken" failed/);
    expect(await tableIn(SCHEMA, 'half_done')).toBe(false); // the whole migration rolled back
    const ran = await app.get(PrismaService).pluginMigration.findMany({ where: { plugin: ID } });
    expect(ran.map((m) => m.name)).not.toContain('003_broken');
  });

  it('migrations without the "database" permission are refused', async () => {
    await upload(zip('1.4.0', [CREATE], ['entries:read', 'entries:write'])).expect(201);
    await restart();
    expect((await plugin()).loadError).toMatch(/"database" permission/);
  });

  it('deleting keeps the data unless dropData is asked for', async () => {
    await upload(zip('1.5.0', [CREATE])).expect(201);
    await restart();
    await auth(http().delete(`/api/plugins/packages/${ID}`)).expect(200);
    expect(await schemaExists()).toBe(true);
    expect(await app.get(PrismaService).pluginMigration.count({ where: { plugin: ID } })).toBe(2); // 001 + 002 from the update

    await upload(zip('1.5.0', [CREATE])).expect(201);
    await auth(http().delete(`/api/plugins/packages/${ID}?dropData=true`)).expect(200);
    expect(await schemaExists()).toBe(false);
    expect(await app.get(PrismaService).pluginMigration.count({ where: { plugin: ID } })).toBe(0);
  });
});
