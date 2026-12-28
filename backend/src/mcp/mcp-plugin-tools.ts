import { MCP_TOOLS, McpTool } from './mcp-tools';

/** The request a plugin tool makes to the site's own API, with the caller's credentials. */
export interface PluginMcpRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** A path on this server, e.g. "/api/my-plugin/items". Never a full URL. */
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

/**
 * An MCP tool a plugin adds to /api/mcp. It doesn't run code with the caller's
 * rights itself: it describes one request to the plugin's own API, which the
 * endpoint sends with the caller's credentials — so the route's guards decide.
 */
export interface PluginMcpTool extends McpTool {
  request(args: Record<string, any>): PluginMcpRequest;
}

interface Registered {
  pluginId: string;
  isEnabled: () => boolean;
  tool: PluginMcpTool;
}

const registry = new Map<string, Registered>();
const TOOL_NAME = /^[a-z][a-z0-9_]{1,63}$/;

/** Called through ctx.mcp.addTool(). Throws on a bad or taken name (at startup, like ctx.on()). */
export function registerPluginMcpTool(pluginId: string, isEnabled: () => boolean, tool: PluginMcpTool): void {
  if (!tool || !TOOL_NAME.test(tool.name ?? '')) throw new Error(`Plugin "${pluginId}": MCP tool names are snake_case (got "${tool?.name}")`);
  if (MCP_TOOLS.some((t) => t.name === tool.name)) throw new Error(`Plugin "${pluginId}": "${tool.name}" is a core MCP tool`);
  const taken = registry.get(tool.name);
  if (taken && taken.pluginId !== pluginId) throw new Error(`Plugin "${pluginId}": MCP tool "${tool.name}" is already added by "${taken.pluginId}"`);
  if (typeof tool.request !== 'function') throw new Error(`Plugin "${pluginId}": MCP tool "${tool.name}" needs a request() function`);
  registry.set(tool.name, { pluginId, isEnabled, tool });
}

/** Tools of plugins that are switched on right now. */
export function enabledPluginMcpTools(): PluginMcpTool[] {
  return [...registry.values()].filter((r) => r.isEnabled()).map((r) => r.tool);
}

export function findPluginMcpTool(name: string): PluginMcpTool | undefined {
  const r = registry.get(name);
  return r && r.isEnabled() ? r.tool : undefined;
}

/** For tests. */
export function clearPluginMcpTools(): void {
  registry.clear();
}

/**
 * The path a plugin tool asked for, checked to stay on this server: the caller's
 * key is attached to the request, so it must never go to another host.
 */
export function safePluginPath(path: unknown): string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || /[\\@\s]|:\/\//.test(path) || /(^|\/)\.\.(\/|$)/.test(path)) {
    throw new Error('Plugin MCP tool asked for an invalid path');
  }
  return path;
}
