import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanDatabase, registerAdmin, inviteUser } from './helpers';
import { makeKey, pluginZip } from './plugin-fixture';
import { env } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { open } from '../src/common/secret-box';

/**
 * Paid plugins through the real app: trial, keys checked by the plugin's own
 * verifier, an unreachable seller, expiry — and the rule that a licence only
 * ever affects updates and admin messages, never whether the plugin runs.
 */
describe('Plugin licences (e2e)', () => {
  jest.setTimeout(180_000);
  let app: INestApplication;
  let admin: string;
  let editor: string;
  const g = globalThis as any;
  const publisher = makeKey();
  const saved = { mode: env.PLUGIN_UPLOADS, keys: env.PLUGIN_TRUSTED_KEYS, dir: process.env.PLUGINS_DIR };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'np-e2e-plugin-licence-'));
  const ID = 'paid';
  const DAY = 86_400_000;

  const http = () => request(app.getHttpServer());
  const as = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  const zip = (version: string) =>
    pluginZip({ id: ID, version, signWith: publisher.privateKey, licence: { required: true, trialDays: 14, purchaseUrl: 'https://example.com/buy' }, verifier: true });
  const upload = (z: Buffer, dryRun = false) =>
    as(admin, http().post(`/api/plugins/packages${dryRun ? '?dryRun=true' : ''}`)).attach('file', z, { filename: 'p.zip', contentType: 'application/zip' });
  const listed = async (token = admin) => (await as(token, http().get('/api/plugins')).expect(200)).body.plugins.find((p: any) => p.id === ID);
  const status = async () => (await as(admin, http().get(`/api/plugins/${ID}/licence`)).expect(200)).body;
  const setKey = (key: string) => as(admin, http().put(`/api/plugins/${ID}/licence`)).send({ key });
  const row = () => app.get(PrismaService).installedPlugin.findUnique({ where: { id: ID } });
  const restart = async () => {
    await app.close();
    app = await createTestApp({ reloadPlugins: true });
  };

  beforeAll(async () => {
    process.env.PLUGINS_DIR = dir;
    (env as any).PLUGIN_UPLOADS = 'signed';
    (env as any).PLUGIN_TRUSTED_KEYS = publisher.pub;
    g.__licenceMode = 'up';
    g.__licenceDays = 0;
    app = await createTestApp();
    await cleanDatabase(app);
    await app.get(PrismaService).installedPlugin.deleteMany({ where: { id: ID } });
    admin = await registerAdmin(app);
    editor = (await inviteUser(app, admin, 'editor@test.com', 'editor')).token;
  });

  afterAll(async () => {
    await app.get(PrismaService).installedPlugin.deleteMany({ where: { id: ID } });
    await cleanDatabase(app);
    await app.close();
    delete g.__licenceMode;
    delete g.__licenceDays;
    (env as any).PLUGIN_UPLOADS = saved.mode;
    (env as any).PLUGIN_TRUSTED_KEYS = saved.keys;
    if (saved.dir === undefined) delete process.env.PLUGINS_DIR;
    else process.env.PLUGINS_DIR = saved.dir;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('a paid plugin warns at upload and starts a 14-day trial when turned on', async () => {
    const review = (await upload(zip('1.0.0'), true).expect(201)).body;
    expect(review.installable).toBe(true);
    expect(review.warnings.join(' ')).toMatch(/14-day free trial/);
    await upload(zip('1.0.0')).expect(201);
    await restart();
    expect((await row())!.trialStartedAt).toBeNull(); // not before it is turned on

    await as(admin, http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: true }).expect(200);
    expect((await row())!.trialStartedAt).not.toBeNull();
    const s = await status();
    expect(s).toMatchObject({ state: 'trial', daysLeft: 14, hasKey: false, updatesAllowed: true, purchaseUrl: 'https://example.com/buy' });
    expect((await listed()).licence.state).toBe('trial');
    expect((await listed(editor)).licence).toBeNull(); // licence details are for admins
    await as(editor, http().put(`/api/plugins/${ID}/licence`)).send({ key: 'GOOD' }).expect(403);
    // The plugin reads the same status.
    expect((await http().get(`/api/plug-${ID}/licence`).expect(200)).body.state).toBe('trial');
  });

  it('a key the seller rejects is refused and not stored', async () => {
    const res = await setKey('NOPE-1234').expect(400);
    expect(res.body.message).toBe('Unknown key');
    expect((await row())!.licenceKey).toBeNull();
    await setKey('has spaces').expect(400);
  });

  it('a good key is stored sealed and shows as valid', async () => {
    const s = (await setKey('GOOD').expect(200)).body;
    expect(s).toMatchObject({ state: 'valid', tier: 'pro', hasKey: true, keyHint: 'GOOD', message: 'Licensed to tests' });
    const stored = (await row())!.licenceKey!;
    expect(stored).toMatch(/^enc:v1:/);
    expect(open(stored)).toBe('GOOD');
    expect(JSON.stringify(await listed())).not.toContain('enc:v1:');
    expect((await http().get(`/api/plug-${ID}/licence`).expect(200)).body.state).toBe('valid');
  });

  it('an unreachable seller keeps the last answer', async () => {
    g.__licenceMode = 'down';
    try {
      const s = (await as(admin, http().post(`/api/plugins/${ID}/licence/check`)).expect(200)).body;
      expect(s.state).toBe('valid');
      expect(s.lastError).toMatch(/unreachable/);
      // A new key while the seller is down is kept, unverified.
      const k = (await setKey('EXPIRING').expect(200)).body;
      expect(k.state).toBe('unverified');
      expect(k.updatesAllowed).toBe(true);
    } finally {
      g.__licenceMode = 'up';
    }
    const after = (await as(admin, http().post(`/api/plugins/${ID}/licence/check`)).expect(200)).body;
    expect(after).toMatchObject({ state: 'expiring', daysLeft: 5, lastError: null });
  });

  it('after the trial ends the plugin keeps running; only updates are refused', async () => {
    await as(admin, http().delete(`/api/plugins/${ID}/licence`)).expect(200);
    await app.get(PrismaService).installedPlugin.update({ where: { id: ID }, data: { trialStartedAt: new Date(Date.now() - 15 * DAY) } });
    await restart();
    const s = await status();
    expect(s).toMatchObject({ state: 'expired', updatesAllowed: false, hasKey: false });

    // Still on, still serving its routes and hooks.
    expect((await listed()).enabled).toBe(true);
    await http().get(`/api/plug-${ID}`).expect(200);
    await as(admin, http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: false }).expect(200);
    await as(admin, http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: true }).expect(200); // turning on is never blocked

    // Updates are refused; reinstalling the same version is not an update.
    const review = (await upload(zip('1.1.0'), true).expect(201)).body;
    expect(review.installable).toBe(false);
    expect(review.problems[0]).toMatch(/Updates need a valid licence/);
    expect((await upload(zip('1.0.0'), true).expect(201)).body.installable).toBe(true);

    // A key brings updates back.
    await setKey('GOOD').expect(200);
    expect((await upload(zip('1.1.0'), true).expect(201)).body.installable).toBe(true);
  });

  it('an expired key counts as expired, not valid', async () => {
    g.__licenceDays = -1;
    try {
      const s = (await as(admin, http().post(`/api/plugins/${ID}/licence/check`)).expect(200)).body;
      expect(s).toMatchObject({ state: 'expired', updatesAllowed: false });
      await http().get(`/api/plug-${ID}`).expect(200);
    } finally {
      g.__licenceDays = 0;
    }
  });

  it('a key that is removed or replaced is released at the seller', async () => {
    g.__licenceReleased = [];
    await setKey('GOOD').expect(200);
    await setKey('EXPIRING').expect(200); // replaces GOOD
    expect(g.__licenceReleased).toEqual(['GOOD']);
    await setKey('EXPIRING').expect(200); // the same key again: nothing to release
    await as(admin, http().delete(`/api/plugins/${ID}/licence`)).expect(200);
    expect(g.__licenceReleased).toEqual(['GOOD', 'EXPIRING']);
    await setKey('NOPE-1').expect(400); // a rejected key changes nothing
    expect(g.__licenceReleased).toEqual(['GOOD', 'EXPIRING']);
    delete g.__licenceReleased;
  });

  it('a key from .env is entered once, on the first start, and never again', async () => {
    await as(admin, http().delete(`/api/plugins/${ID}/licence`)).expect(200);
    await app.get(PrismaService).installedPlugin.update({ where: { id: ID }, data: { trialStartedAt: null } });
    process.env.PLUGIN_LICENCE_PAID = 'GOOD';
    try {
      await restart();
      let s: any;
      for (let i = 0; i < 50 && !(s = await status()).hasKey; i++) await new Promise((r) => setTimeout(r, 100));
      expect(s).toMatchObject({ state: 'valid', hasKey: true, keyHint: 'GOOD' });

      // The admin removes it: it stays removed, even with the .env line still there.
      await as(admin, http().delete(`/api/plugins/${ID}/licence`)).expect(200);
      await restart();
      await new Promise((r) => setTimeout(r, 300));
      expect((await status()).hasKey).toBe(false);
    } finally {
      delete process.env.PLUGIN_LICENCE_PAID;
    }
  });

  it('plugins without a licence have no licence routes', async () => {
    await as(admin, http().get('/api/plugins/word-count/licence')).expect(404);
    await as(admin, http().put('/api/plugins/word-count/licence')).send({ key: 'GOOD' }).expect(400);
  });
});
