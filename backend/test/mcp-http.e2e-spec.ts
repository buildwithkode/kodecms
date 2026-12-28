import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanDatabase, registerAdmin } from './helpers';

/** The built-in remote MCP endpoint, POST /api/mcp (Streamable HTTP, JSON responses). */
describe('MCP endpoint /api/mcp (e2e)', () => {
  let app: INestApplication;
  let server: any;
  let auth: Record<string, string>;
  let writeKey: string;
  let readKey: string;
  let nextId = 1;

  const rpc = (method: string, params?: unknown, headers: Record<string, string> = {}) =>
    request(server).post('/api/mcp').set(headers).send({ jsonrpc: '2.0', id: nextId++, method, params });
  const tool = async (name: string, args: unknown, headers: Record<string, string> = {}) => {
    const res = await rpc('tools/call', { name, arguments: args }, headers).expect(200);
    const text = res.body.result.content[0].text;
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* error text */
    }
    return { isError: !!res.body.result.isError, text, json };
  };

  beforeAll(async () => {
    app = await createTestApp();
    await cleanDatabase(app);
    const token = await registerAdmin(app);
    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer();
    auth = { Authorization: `Bearer ${token}` };
    await request(server).post('/api/content-types').set(auth)
      .send({ name: 'note', schema: [{ name: 'title', type: 'text', required: true }] }).expect(201);
    await request(server).post('/api/note').set(auth).send({ slug: 'hello', data: { title: 'Hello' }, status: 'published' }).expect(201);
    writeKey = (await request(server).post('/api/api-keys').set(auth)
      .send({ name: 'mcp-write', permissions: { access: 'all', contentTypes: ['*'] } }).expect(201)).body.key;
    readKey = (await request(server).post('/api/api-keys').set(auth)
      .send({ name: 'mcp-read', permissions: { access: 'read', contentTypes: ['*'] } }).expect(201)).body.key;
  });

  afterAll(async () => {
    await cleanDatabase(app);
    await app.close();
  });

  it('initializes as kodecms and lists the tools', async () => {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }).expect(200);
    expect(init.body.result.serverInfo.name).toBe('kodecms');
    expect(init.headers['cache-control']).toBe('no-store');
    const list = await rpc('tools/list').expect(200);
    expect(list.body.result.tools.map((t: any) => t.name)).toEqual(
      expect.arrayContaining(['list_content_types', 'list_entries', 'get_entry', 'create_entry', 'update_entry', 'graphql']),
    );
  });

  it('accepts notifications with 202 and no body', async () => {
    const res = await request(server).post('/api/mcp').send({ jsonrpc: '2.0', method: 'notifications/initialized' }).expect(202);
    expect(res.text).toBe('');
  });

  it('reads published content without a key', async () => {
    const types = await tool('list_content_types', {});
    expect(types.json.map((t: any) => t.name)).toContain('note');
    const list = await tool('list_entries', { type: 'note' });
    expect(list.json.data.map((e: any) => e.slug)).toEqual(['hello']);
    const one = await tool('get_entry', { type: 'note', slug: 'hello' });
    expect(one.json.data.title).toBe('Hello');
  });

  it('refuses writes without a key and with a read-only key', async () => {
    expect((await tool('create_entry', { type: 'note', slug: 'nokey', data: { title: 'x' } })).isError).toBe(true);
    expect((await tool('create_entry', { type: 'note', slug: 'readkey', data: { title: 'x' } }, { 'X-API-Key': readKey })).isError).toBe(true);
    const all = await request(server).get('/api/entries').set(auth).expect(200);
    const slugs = (all.body.data ?? all.body).map((e: any) => e.slug);
    expect(slugs).not.toContain('nokey');
    expect(slugs).not.toContain('readkey');
  });

  it('writes a draft with a bearer API key, and keeps it out of public reads', async () => {
    const bearer = { Authorization: `Bearer ${writeKey}` };
    const created = await tool('create_entry', { type: 'note', slug: 'from-ai', data: { title: 'From AI' } }, bearer);
    expect(created.isError).toBe(false);
    expect(created.json.slug).toBe('from-ai');
    const admin = await request(server).get('/api/entries?search=from-ai').set(auth).expect(200);
    const row = (admin.body.data ?? admin.body).find((e: any) => e.slug === 'from-ai');
    expect(row.status).toBe('draft');
    const pub = await tool('get_entry', { type: 'note', slug: 'from-ai' });
    expect(pub.isError).toBe(true);
    const updated = await tool('update_entry', { type: 'note', slug: 'from-ai', data: { title: 'Edited' } }, bearer);
    expect(updated.isError).toBe(false);
  });

  it('reports bad input as tool errors, not crashes', async () => {
    const res = await tool('create_entry', { type: 'note', slug: 'bad', data: {} }, { 'X-API-Key': writeKey });
    expect(res.isError).toBe(true);
    expect((await tool('get_entry', { type: 'note' })).text).toBe('Missing argument: slug');
    expect((await rpc('tools/call', { name: 'nope' }).expect(200)).body.error.code).toBe(-32602);
  });

  it('refuses browser origins the API does not allow', async () => {
    await rpc('ping', undefined, { Origin: 'https://evil.example' }).expect(403);
    await rpc('ping', undefined, { Origin: 'http://localhost:5173' }).expect(200);
  });

  it('never uses the admin login cookie', async () => {
    const token = auth.Authorization.replace('Bearer ', '');
    const res = await tool('create_entry', { type: 'note', slug: 'cookie', data: { title: 'x' } }, { Cookie: `np_token=${token}` });
    expect(res.isError).toBe(true);
  });

  it('only takes POST', async () => {
    const res = await request(server).get('/api/mcp').expect(405);
    expect(res.headers.allow).toBe('POST');
    await request(server).delete('/api/mcp').expect(405);
  });

  it('rejects an unsupported MCP-Protocol-Version header', async () => {
    await rpc('ping', undefined, { 'MCP-Protocol-Version': '1999-01-01' }).expect(400);
    await rpc('ping', undefined, { 'MCP-Protocol-Version': '2025-06-18' }).expect(200);
  });

  it('keeps "mcp" free of content types', async () => {
    await request(server).post('/api/content-types').set(auth).send({ name: 'mcp', schema: [{ name: 'title', type: 'text' }] }).expect(400);
  });
});
