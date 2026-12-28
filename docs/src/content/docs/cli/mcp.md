---
title: MCP server
description: Connect AI assistants such as Claude, Claude Code or Cursor to a KodeCMS site with the Model Context Protocol — by URL, with nothing to install.
sidebar:
  order: 6
---

KodeCMS has a [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server, so an AI assistant can look up your content types, read and search published content, run GraphQL queries and, with an API key, draft new entries.

There are two ways to connect:

| | **By URL** (built in) | **Local** (`npx kodecms mcp`) |
|---|---|---|
| Address | `https://<your backend>/api/mcp` | Runs on your computer |
| Install | Nothing | Node.js 18 or newer |
| Works with | Any client that supports remote MCP servers (Streamable HTTP) | Clients that start a local command (stdio) |

Both have the same tools and the same rules.

## Who can do what

| Caller | Can |
|---|---|
| No key | Read **published** content only |
| API key with `read` access | The same |
| API key with `write` or `all` access | Also create and update entries, in the content types the key covers |

New entries are saved as **drafts** unless the assistant is told to publish, so a person reviews them in the admin first. Drafts are never returned to the assistant. Create a key under **API keys** and limit it to the content types the assistant should touch. See [API keys](/access-control/api-keys/).

## Connect by URL

Your MCP address is your **backend's** URL plus `/api/mcp`, for example `https://cms.example.com/api/mcp`.

**Claude Code:**

```bash
claude mcp add --transport http kodecms https://cms.example.com/api/mcp \
  --header "Authorization: Bearer np_…"
```

**Cursor** (`.cursor/mcp.json`) and other clients that take a URL and headers:

```json title=".cursor/mcp.json"
{
  "mcpServers": {
    "kodecms": {
      "url": "https://cms.example.com/api/mcp",
      "headers": { "Authorization": "Bearer np_…" }
    }
  }
}
```

Leave out the key line for read-only access. Clients that only take a URL (no headers) get read-only access to published content.

The key can be sent as `Authorization: Bearer np_…` or as `X-API-Key: np_…`. Login cookies are never used, so a web page can't act as a signed-in admin, and browser requests from origins outside `CORS_ORIGIN` are refused.

### Good to know

- **Requests count twice towards rate limits:** each tool call is one request to `/api/mcp` and one to the API itself, so per-IP and per-key limits are reached at about half the usual number of tool calls.
- **Behind cPanel (Passenger)** or an unusual setup, the server may not be able to reach itself on its own port. Set `KODECMS_MCP_SELF_URL` to the backend's address, for example `http://127.0.0.1:3000`.
- **A content type named `mcp`** can't be created, because `/api/mcp` is taken.

## Local server

`npx kodecms mcp` runs the same server on your computer and talks to the site's public API over HTTP. It needs Node.js 18 or newer.

| Variable | Required | Meaning |
|---|---|---|
| `KODECMS_URL` | yes | The backend's URL, e.g. `https://cms.example.com` (a trailing `/api` is fine) |
| `KODECMS_API_KEY` | no | An API key (`np_…`), sent as `X-API-Key`. Needed for writes. |

For **Claude Desktop**, add this to `claude_desktop_config.json` (**Settings → Developer → Edit Config**); Cursor takes the same block in `.cursor/mcp.json`:

```json title="claude_desktop_config.json"
{
  "mcpServers": {
    "kodecms": {
      "command": "npx",
      "args": ["-y", "kodecms", "mcp"],
      "env": {
        "KODECMS_URL": "https://cms.example.com",
        "KODECMS_API_KEY": "np_…"
      }
    }
  }
}
```

Leave out `KODECMS_API_KEY` for read-only access. Restart the assistant after editing the file.

For **Claude Code**:

```bash
claude mcp add kodecms \
  -e KODECMS_URL=https://cms.example.com \
  -e KODECMS_API_KEY=np_… \
  -- npx -y kodecms mcp
```

## Tools

| Tool | What it does | API call |
|---|---|---|
| `list_content_types` | Lists content types with their fields: name, type, `required`, relation target and cardinality, select choices | GraphQL `contentTypes` |
| `list_entries` | Lists published entries of a type, with `where`, `search`, `sort`, `page`, `limit` (1–100), `locale`, `fallback` and `populate` | `GET /api/{type}` |
| `get_entry` | Gets one published entry by slug, with `locale`, `fallback` and `populate` | `GET /api/{type}/{slug}` |
| `create_entry` | Creates an entry from `slug`, `data`, `locale` and `status`. Saved as a **draft** unless `status` is `published`. | `POST /api/{type}` |
| `update_entry` | Replaces an entry's `data` (send every field to keep) | `PUT /api/{type}/{slug}` |
| `graphql` | Runs a GraphQL query with optional variables | `POST /graphql` |

Plugins can add their own tools, which appear in the list while the plugin is on. See [Building plugins](/extending/building-plugins/#tools-for-ai-assistants).

`list_entries` and `get_entry` take the same filters as the REST API (see [Querying](/apis/querying/)), and the server checks every write the same way it checks API writes: field validation, field write rules and the key's scope. Errors come back to the assistant as the API's message.

The server tells the assistant to call `list_content_types` first and to prefer drafts, so a person reviews new content in the admin before it goes live.

## Example prompts

- "Which content types does the site have?"
- "List the five newest blog posts with their authors."
- "Find posts mentioning 'pricing' and summarize them."
- "Draft a blog post about our new release, as a draft."

## Trying it by hand

The built-in endpoint answers plain JSON-RPC over POST:

```bash
curl -s https://cms.example.com/api/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_content_types","arguments":{}}}'
```

The local server:

```bash
KODECMS_URL=https://cms.example.com npx kodecms mcp
```

It speaks JSON-RPC over stdin and stdout and prints `[kodecms-mcp] serving <url> (read-only)` (or `(with API key)`) to stderr. Started without `KODECMS_URL`, it prints a sample client configuration and exits.
