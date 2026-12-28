import { All, Controller, Post, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { corsOrigin } from '../common/cors-origin';
import { NODEPRESS_VERSION } from '../plugin/plugin.registry';
import { handleMcpMessage, JsonRpcResponse } from './mcp-protocol';
import { createMcpApi } from './mcp-tools';

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/** Whether the browser Origin (if any) is one the API accepts — guards against DNS rebinding. */
function originAllowed(origin: string | undefined): boolean {
  let ok = false;
  corsOrigin(origin, (_err, allowed) => {
    ok = !!allowed;
  });
  return ok;
}

/**
 * The caller's credentials for the site's own API. A bearer `np_…` key is the
 * API key header clients like Claude Code can set; any other bearer is a login
 * token. Cookies are never passed on, so a web page can't act as a signed-in admin.
 */
export function mcpForwardHeaders(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const apiKey = req.headers['x-api-key'];
  const auth = req.headers.authorization;
  if (typeof apiKey === 'string' && apiKey) out['X-API-Key'] = apiKey;
  else if (typeof auth === 'string' && /^Bearer\s+np_/i.test(auth)) out['X-API-Key'] = auth.replace(/^Bearer\s+/i, '').trim();
  else if (typeof auth === 'string' && auth) out.Authorization = auth;
  // So per-IP limits and the audit log see the real client, not this server.
  if (req.ip) out['X-Forwarded-For'] = req.ip;
  return out;
}

/** This server's own address: the port the request came in on (or MCP_SELF_URL / APP_URL). */
function selfBase(req: Request): string {
  const configured = process.env.KODECMS_MCP_SELF_URL || process.env.NODEPRESS_MCP_SELF_URL;
  if (configured) return configured;
  const port = req.socket?.localPort;
  if (port) return `http://127.0.0.1:${port}`;
  return process.env.APP_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;
}

/**
 * Remote MCP server (Streamable HTTP, stateless, JSON responses) at /api/mcp, so
 * an AI assistant connects with just the URL — no `npx` on the user's computer.
 */
@ApiExcludeController()
@Controller('mcp')
export class McpController {
  @Post()
  async post(@Req() req: Request, @Res() res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    if (!originAllowed(req.headers.origin)) {
      res.status(403).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Origin not allowed' } });
      return;
    }
    const asked = req.headers['mcp-protocol-version'];
    if (typeof asked === 'string' && !SUPPORTED_VERSIONS.includes(asked)) {
      res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: `Unsupported MCP-Protocol-Version: ${asked}` } });
      return;
    }
    const body = req.body;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }

    const api = createMcpApi(selfBase(req), mcpForwardHeaders(req));
    if (Array.isArray(body)) {
      if (!body.length) {
        res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
        return;
      }
      const replies: JsonRpcResponse[] = [];
      for (const msg of body.slice(0, 20)) {
        const r = await handleMcpMessage(msg, api, NODEPRESS_VERSION);
        if (r) replies.push(r);
      }
      if (replies.length) res.status(200).json(replies);
      else res.status(202).end();
      return;
    }
    const reply = await handleMcpMessage(body, api, NODEPRESS_VERSION);
    if (reply) res.status(200).json(reply);
    else res.status(202).end();
  }

  /** No server-to-client stream and no sessions: GET and DELETE aren't offered. */
  @All()
  other(@Res() res: Response): void {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method not allowed — send JSON-RPC with POST' } });
  }
}
