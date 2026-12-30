import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanDatabase, registerAdmin, inviteUser } from './helpers';
import { makeKey, pluginZip } from './plugin-fixture';
import { env } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Plugin admin pages through the real app: an uploaded plugin lists pages in
 * its manifest; the plugin list tells the admin about them, and their scripts
 * are served only while the plugin is on, to users who may see the page.
 */
describe('Plugin admin pages (e2e)', () => {
  jest.setTimeout(180_000);
  let app: INestApplication;
  let admin: string;
  let editor: string;
  let viewer: string;
  const publisher = makeKey();
  const saved = { mode: env.PLUGIN_UPLOADS, keys: env.PLUGIN_TRUSTED_KEYS, dir: process.env.PLUGINS_DIR };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'np-e2e-plugin-pages-'));
  const NOTES_JS = 'export default (np) => () => np.React.createElement("p", null, "notes page");';

  const http = () => request(app.getHttpServer());
  const as = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  const script = (id: string, page: string, token?: string) => {
    const r = http().get(`/api/plugins/${id}/admin-script`).query({ page });
    return token ? as(token, r) : r;
  };
  const plugin = async (id: string, token = admin) =>
    (await as(token, http().get('/api/plugins')).expect(200)).body.plugins.find((p: any) => p.id === id);
  const toggle = (id: string, enabled: boolean) => as(admin, http().patch(`/api/plugins/${id}/toggle`)).send({ enabled }).expect(200);
  const restart = async () => {
    await app.close();
    app = await createTestApp({ reloadPlugins: true });
  };
  const upload = (zip: Buffer) =>
    as(admin, http().post('/api/plugins/packages')).attach('file', zip, { filename: 'plugin.zip', contentType: 'application/zip' }).expect(201);
  const zip = (id: string, adminPages: any[]) =>
    pluginZip({
      id,
      signWith: publisher.privateKey,
      codeManifest: {
        adminModules: [{ key: 'notes', label: 'Notes', defaults: { editor: 'view' } }],
        adminPages,
      },
      extraFiles: { 'admin/notes.js': NOTES_JS, 'admin/secret.js': 'export default () => () => null;' },
    });

  beforeAll(async () => {
    process.env.PLUGINS_DIR = dir;
    (env as any).PLUGIN_UPLOADS = 'signed';
    (env as any).PLUGIN_TRUSTED_KEYS = publisher.pub;
    app = await createTestApp();
    await cleanDatabase(app);
    await app.get(PrismaService).installedPlugin.deleteMany({ where: { id: { in: ['pages', 'bad-pages'] } } });
    admin = await registerAdmin(app);
    editor = (await inviteUser(app, admin, 'editor@test.com', 'editor')).token;
    viewer = (await inviteUser(app, admin, 'viewer@test.com', 'viewer')).token;
  });

  afterAll(async () => {
    await app.get(PrismaService).installedPlugin.deleteMany({ where: { id: { in: ['pages', 'bad-pages'] } } });
    await cleanDatabase(app);
    await app.close();
    (env as any).PLUGIN_UPLOADS = saved.mode;
    (env as any).PLUGIN_TRUSTED_KEYS = saved.keys;
    if (saved.dir === undefined) delete process.env.PLUGINS_DIR;
    else process.env.PLUGINS_DIR = saved.dir;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('pages appear and their scripts are served only while the plugin is on', async () => {
    await upload(zip('pages', [
      { path: '', label: 'Notes', icon: 'StickyNote', module: 'notes', script: 'admin/notes.js' },
      { path: 'secret', label: 'Secret', script: 'admin/secret.js' },
    ]));
    await restart();
    expect((await plugin('pages')).adminPages).toEqual([]); // uploaded plugins start off
    await script('pages', '', admin).expect(404);

    await toggle('pages', true);
    const pages = (await plugin('pages')).adminPages;
    expect(pages).toEqual([
      { path: '', label: 'Notes', icon: 'StickyNote', module: 'notes', hidden: false },
      { path: 'secret', label: 'Secret', icon: null, module: null, hidden: false },
    ]);
    expect(JSON.stringify(pages)).not.toContain('admin/notes.js'); // file paths stay on the server

    const res = await script('pages', '', admin).expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/javascript/);
    expect(res.headers['cache-control']).toBe('private, no-cache');
    expect(res.text).toBe(NOTES_JS);
  });

  it('access follows the page module; pages without one are for admins only', async () => {
    await script('pages', '').expect(401);
    await script('pages', '', editor).expect(200); // editor: notes = view by default
    await script('pages', '', viewer).expect(403); // viewer: none
    await script('pages', 'secret', admin).expect(200);
    await script('pages', 'secret', editor).expect(403);
    await script('pages', 'nope', admin).expect(404);
    await script('no-such-plugin', '', admin).expect(404);
  });

  it('turning the plugin off hides its pages again', async () => {
    await toggle('pages', false);
    expect((await plugin('pages')).adminPages).toEqual([]);
    await script('pages', '', admin).expect(404);
  });

  it('a page whose script would leave the plugin folder stops the plugin from loading', async () => {
    await upload(zip('bad-pages', [{ path: '', label: 'Bad', script: '../../outside.js' }]));
    await restart();
    expect((await plugin('bad-pages')).loadError).toMatch(/Invalid admin pages/);
  });

  it('a bundled plugin serves its page from its own folder', async () => {
    await toggle('word-count', true);
    const res = await script('word-count', '', admin).expect(200);
    expect(res.text).toContain('export default function page(np)');
    expect((await plugin('word-count')).adminPages[0]).toMatchObject({ path: '', label: 'Reading time' });
  });
});
