import { MCP_PROTOCOL_VERSION, MCP_TOOLS, McpApi, mcpQueryString } from './mcp-tools';
import { enabledPluginMcpTools, findPluginMcpTool, safePluginPath } from './mcp-plugin-tools';

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/**
 * Handle one JSON-RPC message. Returns the response, or null for notifications
 * and client responses (the endpoint answers those with 202 and no body).
 */
export async function handleMcpMessage(message: any, api: McpApi, version: string): Promise<JsonRpcResponse | null> {
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;
  if (typeof method !== 'string') return null; // a client's response to a server request — we never send any
  const reply = (result: unknown): JsonRpcResponse | null => (isNotification ? null : { jsonrpc: '2.0', id, result });
  const error = (code: number, msg: string): JsonRpcResponse | null => (isNotification ? null : { jsonrpc: '2.0', id, error: { code, message: msg } });

  switch (method) {
    case 'initialize': {
      const asked = params?.protocolVersion;
      return reply({
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'kodecms', title: 'KodeCMS', version },
        instructions:
          'KodeCMS headless CMS. Call list_content_types first. Without an API key only published content is readable; created entries are drafts by default.',
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({
        tools: [...MCP_TOOLS, ...enabledPluginMcpTools().map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))],
      });
    case 'tools/call': {
      const name = params?.name;
      const pluginTool = typeof name === 'string' ? findPluginMcpTool(name) : undefined;
      if (!pluginTool && !MCP_TOOLS.some((t) => t.name === name)) return error(-32602, `Unknown tool: ${name}`);
      const args = params?.arguments;
      if (args !== undefined && (typeof args !== 'object' || args === null || Array.isArray(args))) return error(-32602, 'arguments must be an object');
      try {
        let result: unknown;
        if (pluginTool) {
          const req = pluginTool.request(args || {});
          result = await api.request(req.method, `${safePluginPath(req.path)}${mcpQueryString(req.query ?? {})}`, req.body);
        } else {
          result = await api.call(name, args || {});
        }
        return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] });
      } catch (err) {
        return reply({ content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }], isError: true });
      }
    }
    default:
      if (isNotification) return null; // notifications/initialized etc.
      return error(-32601, `Method not found: ${method}`);
  }
}
