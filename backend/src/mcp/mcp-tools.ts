/**
 * The MCP tools: what an AI assistant may do with a KodeCMS site.
 *
 * Mirrors cli/src/mcp.js (the stdio server) — keep the tool names, schemas and
 * behaviour in step. Every tool is a request to this site's own public API, so
 * the usual guards decide what the caller may read or write: no key = published
 * content only; a write/all API key (or an admin login) = drafts and writes.
 */

export const MCP_PROTOCOL_VERSION = '2025-06-18';

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpTool[] = [
  {
    name: 'list_content_types',
    description: 'List the content types on the site with their fields (names, types, relations). Call this first to learn what can be queried.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_entries',
    description:
      'List published entries of a content type. Supports filters (where), full-text search, sorting, paging, language and relation population — the same options as GET /api/{type}.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', description: 'Content type name, e.g. "post"' },
        where: {
          type: 'object',
          description:
            'Filters, e.g. {"featured":{"eq":true},"author":{"slug":{"eq":"jane"}}}. Operators: eq ne gt gte lt lte in notIn contains startsWith endsWith null notNull; OR/AND arrays.',
        },
        search: { type: 'string' },
        sort: { type: 'string', description: '"createdAt:desc" (default), "updatedAt:asc", "slug:asc", "position:asc" (admin order)…' },
        page: { type: 'integer', minimum: 1 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        locale: { type: 'string' },
        fallback: { type: 'boolean', description: 'Use default-language entries where a translation is missing' },
        populate: { type: 'array', items: { type: 'string' }, description: 'Relation fields to inline, e.g. ["author"]' },
      },
      required: ['type'],
    },
  },
  {
    name: 'get_entry',
    description: 'Get one published entry by slug.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        slug: { type: 'string' },
        locale: { type: 'string' },
        fallback: { type: 'boolean' },
        populate: { type: 'array', items: { type: 'string' } },
      },
      required: ['type', 'slug'],
    },
  },
  {
    name: 'create_entry',
    description:
      'Create an entry (needs a write API key). It is saved as a DRAFT unless status is "published" — prefer drafts so a person reviews them. `data` must match the content type\'s fields.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        slug: { type: 'string', description: 'lowercase-words-with-hyphens, unique within the type' },
        data: { type: 'object' },
        locale: { type: 'string' },
        status: { type: 'string', enum: ['draft', 'published'], default: 'draft' },
      },
      required: ['type', 'slug', 'data'],
    },
  },
  {
    name: 'update_entry',
    description: 'Replace the data of an existing entry (needs a write API key). Read it first and send every field you want to keep.',
    inputSchema: {
      type: 'object',
      properties: { type: { type: 'string' }, slug: { type: 'string' }, data: { type: 'object' }, locale: { type: 'string' } },
      required: ['type', 'slug', 'data'],
    },
  },
  {
    name: 'graphql',
    description: 'Run a GraphQL query against /graphql. Each content type has typed queries, e.g. { posts(limit: 5) { data { slug data { title } } } }.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' }, variables: { type: 'object' } },
      required: ['query'],
    },
  },
];

/** Same bracket form as common/query-parser.ts reads (`where[a][eq]=1`, `populate=a,b`). */
export function mcpQueryString(params: Record<string, unknown>): string {
  const parts: string[] = [];
  const add = (key: string, value: unknown): void => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      if (value.length && value.every((v) => typeof v !== 'object')) parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value.join(','))}`);
      else value.forEach((v, i) => add(`${key}[${i}]`, v));
    } else if (typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) add(`${key}[${k}]`, v);
    } else {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  };
  for (const [k, v] of Object.entries(params)) add(k, v);
  return parts.length ? `?${parts.join('&')}` : '';
}

export interface McpApi {
  call(name: string, args: Record<string, any>): Promise<unknown>;
  /** A plain request to the site's own API (plugin tools). `path` is already checked. */
  request(method: string, path: string, body?: unknown): Promise<unknown>;
}

/**
 * `base` is the site's own address (http://127.0.0.1:<port> from the endpoint);
 * `headers` carry the caller's credentials and client address to every request.
 */
export function createMcpApi(base: string, headers: Record<string, string>, fetchImpl: typeof fetch = fetch): McpApi {
  const root = base.replace(/\/+$/, '');
  const request = async (method: string, path: string, body?: unknown): Promise<any> => {
    const h: Record<string, string> = { Accept: 'application/json', ...headers };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await fetchImpl(`${root}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    const text = await res.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    if (!res.ok) {
      const msg = json && json.message ? (Array.isArray(json.message) ? json.message.join(', ') : json.message) : `HTTP ${res.status}`;
      const details = json && json.errors ? ` — ${JSON.stringify(json.errors)}` : '';
      throw new Error(`${method} ${path}: ${msg}${details}`);
    }
    return json;
  };
  const enc = (v: unknown) => encodeURIComponent(String(v ?? ''));
  const need = (a: Record<string, any>, ...keys: string[]) => {
    for (const k of keys) if (a[k] === undefined || a[k] === null || a[k] === '') throw new Error(`Missing argument: ${k}`);
  };

  return {
    request,
    async call(name, a = {}) {
      switch (name) {
        case 'list_content_types': {
          const res = await request('POST', '/graphql', { query: '{ contentTypes { name schema allowedMethods } }' });
          if (res.errors) throw new Error(res.errors[0].message);
          return res.data.contentTypes.map((ct: any) => ({
            name: ct.name,
            allowedMethods: ct.allowedMethods,
            fields: (ct.schema || []).map((f: any) => ({
              name: f.name,
              type: f.type,
              ...(f.required ? { required: true } : {}),
              ...(f.type === 'relation'
                ? { relatedContentType: f.options?.relatedContentType, cardinality: f.options?.cardinality, ...(f.options?.mappedBy ? { readOnly: true } : {}) }
                : {}),
              ...(f.type === 'select' ? { choices: f.options?.choices } : {}),
            })),
          }));
        }
        case 'list_entries':
          need(a, 'type');
          return request('GET', `/api/${enc(a.type)}${mcpQueryString({
            where: a.where, search: a.search, sort: a.sort, page: a.page, limit: a.limit,
            locale: a.locale, fallback: a.fallback, populate: a.populate,
          })}`);
        case 'get_entry':
          need(a, 'type', 'slug');
          return request('GET', `/api/${enc(a.type)}/${enc(a.slug)}${mcpQueryString({ locale: a.locale, fallback: a.fallback, populate: a.populate })}`);
        case 'create_entry':
          need(a, 'type', 'slug', 'data');
          return request('POST', `/api/${enc(a.type)}`, { slug: a.slug, data: a.data, locale: a.locale, status: a.status || 'draft' });
        case 'update_entry':
          need(a, 'type', 'slug', 'data');
          return request('PUT', `/api/${enc(a.type)}/${enc(a.slug)}`, { data: a.data, locale: a.locale });
        case 'graphql': {
          need(a, 'query');
          const res = await request('POST', '/graphql', { query: a.query, variables: a.variables });
          if (res.errors && res.errors.length) throw new Error(res.errors.map((e: any) => e.message).join('; '));
          return res.data;
        }
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    },
  };
}
