import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanDatabase, registerAdmin } from './helpers';
import { makeKey, pluginZip } from './plugin-fixture';
import { env } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { PluginRegistry } from '../src/plugin/plugin.registry';

/**
 * Password-type plugin settings through the real app: stored sealed, shown
 * masked, handed to the plugin in plain text — also after a restart, and also
 * when an older install saved them in plain text.
 */
describe('Plugin secrets (e2e)', () => {
  jest.setTimeout(180_000);
  let app: INestApplication;
  let admin: string;
  const publisher = makeKey();
  const saved = { mode: env.PLUGIN_UPLOADS, keys: env.PLUGIN_TRUSTED_KEYS, dir: process.env.PLUGINS_DIR };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'np-e2e-plugin-secrets-'));
  const ID = 'mailer';

  const http = () => request(app.getHttpServer());
  const as = (r: request.Test) => r.set('Authorization', `Bearer ${admin}`);
  const row = () => app.get(PrismaService).installedPlugin.findUnique({ where: { id: ID } });
  const restart = async () => {
    await app.close();
    app = await createTestApp({ reloadPlugins: true });
  };

  beforeAll(async () => {
    process.env.PLUGINS_DIR = dir;
    (env as any).PLUGIN_UPLOADS = 'signed';
    (env as any).PLUGIN_TRUSTED_KEYS = publisher.pub;
    app = await createTestApp();
    await cleanDatabase(app);
    await app.get(PrismaService).installedPlugin.deleteMany({ where: { id: ID } });
    admin = await registerAdmin(app);
    const zip = pluginZip({
      id: ID,
      signWith: publisher.privateKey,
      configSchema: [
        { name: 'apiKey', label: 'API key', type: 'password' },
        { name: 'account', label: 'Account', type: 'text' },
      ],
    });
    await as(http().post('/api/plugins/packages')).attach('file', zip, { filename: 'p.zip', contentType: 'application/zip' }).expect(201);
    await restart();
    await as(http().patch(`/api/plugins/${ID}/toggle`)).send({ enabled: true }).expect(200);
  });

  afterAll(async () => {
    await app.get(PrismaService).installedPlugin.deleteMany({ where: { id: ID } });
    await app.get(PrismaService).pluginPackage.deleteMany({ where: { id: ID } });
    await cleanDatabase(app);
    await app.close();
    (env as any).PLUGIN_UPLOADS = saved.mode;
    (env as any).PLUGIN_TRUSTED_KEYS = saved.keys;
    if (saved.dir === undefined) delete process.env.PLUGINS_DIR;
    else process.env.PLUGINS_DIR = saved.dir;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('password settings are stored sealed and reach the plugin plain, also after a restart', async () => {
    await as(http().put(`/api/plugins/${ID}/config`)).send({ apiKey: 'key_secret_e2e', account: 'acct_1' }).expect(200);
    const stored = (await row())!.config as Record<string, any>;
    expect(stored.apiKey).toMatch(/^enc:v1:/);
    expect(JSON.stringify(stored)).not.toContain('key_secret_e2e');
    expect(stored.account).toBe('acct_1'); // not a password setting: stored as is
    expect(app.get(PluginRegistry).getConfig(ID).apiKey).toBe('key_secret_e2e');

    // The admin listing shows the mask, never the value.
    const listed = await as(http().get('/api/plugins')).expect(200);
    expect(JSON.stringify(listed.body)).not.toContain('key_secret_e2e');

    await restart();
    expect(app.get(PluginRegistry).getConfig(ID).apiKey).toBe('key_secret_e2e');
  });

  it('a secret stored in plain text before sealing existed is sealed at startup', async () => {
    const prisma = app.get(PrismaService);
    const before = await row();
    await prisma.installedPlugin.update({ where: { id: ID }, data: { config: { ...(before!.config as object), apiKey: 'legacy_plain' } } });
    await restart();
    expect(((await row())!.config as any).apiKey).toMatch(/^enc:v1:/);
    expect(app.get(PluginRegistry).getConfig(ID).apiKey).toBe('legacy_plain');
  });
});
