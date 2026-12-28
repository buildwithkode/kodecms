import { handleMcpMessage } from './mcp-protocol';
import { createMcpApi, mcpQueryString, MCP_TOOLS } from './mcp-tools';
import { mcpForwardHeaders } from './mcp.controller';

const api = { call: jest.fn() };

describe('handleMcpMessage', () => {
  beforeEach(() => api.call.mockReset());

  it('initializes as kodecms and echoes a supported protocol version', async () => {
    const r: any = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, api, '1.0.0');
    expect(r.result.serverInfo.name).toBe('kodecms');
    expect(r.result.protocolVersion).toBe('2025-03-26');
    expect(r.result.capabilities).toEqual({ tools: {} });
  });

  it('answers an unknown protocol version with its own', async () => {
    const r: any = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, api, '1');
    expect(r.result.protocolVersion).toBe('2025-06-18');
  });

  it('lists the tools', async () => {
    const r: any = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, api, '1');
    expect(r.result.tools.map((t: any) => t.name)).toEqual(MCP_TOOLS.map((t) => t.name));
  });

  it('returns tool results as text, and tool failures as isError', async () => {
    api.call.mockResolvedValueOnce({ ok: 1 });
    const ok: any = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_entries', arguments: { type: 'post' } } }, api, '1');
    expect(JSON.parse(ok.result.content[0].text)).toEqual({ ok: 1 });
    expect(api.call).toHaveBeenCalledWith('list_entries', { type: 'post' });

    api.call.mockRejectedValueOnce(new Error('nope'));
    const bad: any = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_entry', arguments: {} } }, api, '1');
    expect(bad.result.isError).toBe(true);
    expect(bad.result.content[0].text).toBe('nope');
  });

  it('rejects unknown tools, bad arguments, unknown methods and non-JSON-RPC', async () => {
    expect(((await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'rm_rf' } }, api, '1')) as any).error.code).toBe(-32602);
    expect(((await handleMcpMessage({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'graphql', arguments: [1] } }, api, '1')) as any).error.code).toBe(-32602);
    expect(((await handleMcpMessage({ jsonrpc: '2.0', id: 7, method: 'resources/list' }, api, '1')) as any).error.code).toBe(-32601);
    expect(((await handleMcpMessage({ id: 8, method: 'ping' }, api, '1')) as any).error.code).toBe(-32600);
    expect(api.call).not.toHaveBeenCalled();
  });

  it('sends nothing back for notifications and client responses', async () => {
    expect(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, api, '1')).toBeNull();
    expect(await handleMcpMessage({ jsonrpc: '2.0', id: 9, result: {} }, api, '1')).toBeNull();
  });
});

describe('createMcpApi', () => {
  const fetchMock = jest.fn();
  const respond = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

  beforeEach(() => fetchMock.mockReset());

  it('calls the public API with the caller headers and bracket query strings', async () => {
    fetchMock.mockReturnValueOnce(respond(200, { data: [] }));
    const tools = createMcpApi('http://127.0.0.1:9/', { 'X-API-Key': 'np_x' }, fetchMock as any);
    await tools.call('list_entries', { type: 'blog post', where: { a: { eq: 1 } }, populate: ['author', 'tags'] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:9/api/blog%20post?where%5Ba%5D%5Beq%5D=1&populate=author%2Ctags');
    expect(init.headers['X-API-Key']).toBe('np_x');
    expect(init.redirect).toBe('manual');
  });

  it('creates drafts by default and surfaces API errors', async () => {
    fetchMock.mockReturnValueOnce(respond(422, { message: 'Invalid data', errors: [{ path: 'title' }] }));
    const tools = createMcpApi('http://h', {}, fetchMock as any);
    await expect(tools.call('create_entry', { type: 'post', slug: 'a', data: {} })).rejects.toThrow(/Invalid data — \[\{"path":"title"\}\]/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).status).toBe('draft');
  });

  it('refuses calls missing required arguments without a request', async () => {
    const tools = createMcpApi('http://h', {}, fetchMock as any);
    await expect(tools.call('get_entry', { type: 'post' })).rejects.toThrow('Missing argument: slug');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('serializes nested query values the way the API parses them', () => {
    expect(mcpQueryString({ where: { OR: [{ a: { eq: 1 } }, { b: { eq: 2 } }] } })).toBe('?where%5BOR%5D%5B0%5D%5Ba%5D%5Beq%5D=1&where%5BOR%5D%5B1%5D%5Bb%5D%5Beq%5D=2');
  });
});

describe('mcpForwardHeaders', () => {
  const req = (headers: Record<string, string>) => ({ headers, ip: '203.0.113.9' }) as any;

  it('turns a bearer API key into X-API-Key and passes the client address', () => {
    expect(mcpForwardHeaders(req({ authorization: 'Bearer np_abc' }))).toEqual({ 'X-API-Key': 'np_abc', 'X-Forwarded-For': '203.0.113.9' });
  });

  it('passes a login token as Authorization, and never cookies', () => {
    const h = mcpForwardHeaders(req({ authorization: 'Bearer eyJ.x.y', cookie: 'np_token=secret' }));
    expect(h).toEqual({ Authorization: 'Bearer eyJ.x.y', 'X-Forwarded-For': '203.0.113.9' });
  });

  it('prefers an explicit X-API-Key', () => {
    expect(mcpForwardHeaders(req({ 'x-api-key': 'np_k', authorization: 'Bearer eyJ' }))['X-API-Key']).toBe('np_k');
  });
});
