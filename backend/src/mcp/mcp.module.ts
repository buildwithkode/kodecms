import { Module } from '@nestjs/common';
import { McpController } from './mcp.controller';

/** POST /api/mcp — a remote MCP server over the site's own public API. Must load before DynamicApiModule. */
@Module({ controllers: [McpController] })
export class McpModule {}
