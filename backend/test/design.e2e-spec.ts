import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanDatabase, registerAdmin } from './helpers';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Site design (e2e)', () => {
  let app: INestApplication;
  let admin: string;
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    app = await createTestApp();
    await cleanDatabase(app);
    admin = await registerAdmin(app);
    // Start from the defaults (and an empty cache) whatever an earlier run left behind.
    await http().post('/api/design/reset').set(auth(admin)).expect(201);
  });

  afterAll(async () => {
    await http().post('/api/design/reset').set(auth(admin)).expect(201);
    await cleanDatabase(app);
    await app.close();
  });

  it('serves the defaults to anyone, as JSON and as CSS', async () => {
    const res = await http().get('/api/design').expect(200);
    expect(res.headers['cache-control']).toContain('public');
    expect(res.body).toMatchObject({ colors: { primary: '#4f46e5' }, radius: 'medium', radiusPx: 8, googleFontsUrl: null });
    const css = await http().get('/api/design/tokens.css').expect(200);
    expect(css.headers['content-type']).toMatch(/text\/css/);
    expect(css.text).toContain('--np-color-primary: #4f46e5;');
  });

  it('only signed-in users with access see or change the settings', async () => {
    await http().get('/api/design/settings').expect(401);
    await http().put('/api/design/settings').send({ radius: 'none' }).expect(401);
  });

  it('saves a change, which the public endpoint then shows', async () => {
    const saved = await http().put('/api/design/settings').set(auth(admin))
      .send({ colors: { primary: '#0F766E' }, font: { heading: 'Lora' }, header: { layout: 'center' } }).expect(200);
    expect(saved.body.colors.primary).toBe('#0f766e');
    expect(saved.body.colors.background).toBe('#ffffff');
    const pub = await http().get('/api/design').expect(200);
    expect(pub.body).toMatchObject({ colors: { primary: '#0f766e' }, font: { heading: 'Lora', body: 'system' }, header: { layout: 'center' } });
    expect(pub.body.googleFontsUrl).toContain('family=Lora');
    const css = await http().get('/api/design/tokens.css').expect(200);
    expect(css.text.startsWith('@import url("https://fonts.googleapis.com/css2?family=Lora')).toBe(true);
    const logs = await app.get(PrismaService).auditLog.findMany({ where: { resource: 'settings', resourceId: 'design' } });
    expect(logs.filter((l) => !(l.metadata as any)?.reset).length).toBe(1);
  });

  it('refuses bad values and changes nothing', async () => {
    const res = await http().put('/api/design/settings').set(auth(admin)).send({ colors: { primary: 'teal' } }).expect(400);
    expect(res.body.message).toMatch(/colour like/);
    expect((await http().get('/api/design/settings').set(auth(admin)).expect(200)).body.colors.primary).toBe('#0f766e');
  });

  it('resets to the defaults', async () => {
    const res = await http().post('/api/design/reset').set(auth(admin)).expect(201);
    expect(res.body.colors.primary).toBe('#4f46e5');
    expect((await http().get('/api/design').expect(200)).body.header.layout).toBe('left');
  });

  it('is part of the site export and import', async () => {
    await http().put('/api/design/settings').set(auth(admin)).send({ radius: 'full', logoUrl: '/uploads/logo.png' }).expect(200);
    const bundle = (await http().get('/api/site/export').set(auth(admin)).expect(200)).body;
    expect(bundle.design).toMatchObject({ radius: 'full', logoUrl: '/uploads/logo.png' });
    await http().post('/api/design/reset').set(auth(admin)).expect(201);
    const dry = await http().post('/api/site/import?dryRun=true').set(auth(admin)).send(bundle).expect((r) => expect(r.status).toBeLessThan(300));
    expect(dry.body.extras?.design).toMatchObject({ total: 1, toUpdate: 1 });
    await http().post('/api/site/import').set(auth(admin)).send(bundle).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await http().get('/api/design').expect(200)).body).toMatchObject({ radius: 'full', logoUrl: '/uploads/logo.png' });
  });
});
