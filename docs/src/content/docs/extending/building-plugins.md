---
title: Building plugins
description: Write a KodeCMS plugin, from the manifest and Nest module to hooks, vetoes, settings, background jobs and API routes.
sidebar:
  order: 2
---

A KodeCMS plugin is a [NestJS](https://docs.nestjs.com/) module plus a **manifest** that describes it. The module's services talk to KodeCMS through a **plugin context**: they subscribe to entry events, read their settings and queue background jobs.

There are two ways to ship one:

| | Bundled | Uploaded |
|---|---|---|
| Lives in | your KodeCMS code, `backend/src/plugins/<id>/` | a `.zip` package, stored in the database |
| Installed by | registering it in `backend/src/plugin/plugins.config.ts` | an admin, under **Plugins → Upload plugin** or **Browse** |
| Written in | TypeScript, compiled with the backend | compiled JavaScript (CommonJS) |
| Imports the SDK from | `../../plugin/plugin-sdk` | `@nodepress/plugin-sdk` |
| Good for | features specific to your install | plugins you share or sell |

The code is the same either way. This page builds a small plugin, then covers each part.

## A complete example

This plugin stamps an `_excerpt` on every saved entry and rejects entries without a title in the `blog` content type.

```ts title="manifest.ts"
import { PluginManifest } from '@nodepress/plugin-sdk';

export const ExcerptManifest: PluginManifest = {
  id: 'excerpt',
  name: 'Auto Excerpt',
  version: '1.0.0',
  description: 'Stores a short excerpt of the body on every entry.',
  author: 'Acme',
  category: 'content',
  icon: 'Scissors',
  nodepress: '^1.7.0',
  permissions: ['entries:write'],
  configSchema: [
    { name: 'sourceField', label: 'Field to excerpt', type: 'text', defaultValue: 'body', required: true },
    { name: 'length', label: 'Length (characters)', type: 'number', defaultValue: 160 },
  ],
  defaultConfig: { sourceField: 'body', length: 160 },
};
```

```ts title="excerpt.service.ts"
import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  EntryLifecyclePayload, InjectPluginContext, PluginContext, PluginEvents, PluginVetoError,
} from '@nodepress/plugin-sdk';

@Injectable()
export class ExcerptService implements OnModuleInit {
  constructor(@InjectPluginContext() private readonly ctx: PluginContext) {}

  onModuleInit() {
    const handler = (p: EntryLifecyclePayload) => this.beforeSave(p);
    this.ctx.on(PluginEvents.ENTRY_BEFORE_CREATE, handler);
    this.ctx.on(PluginEvents.ENTRY_BEFORE_UPDATE, handler);
  }

  private beforeSave(payload: EntryLifecyclePayload) {
    const data = payload.data;
    if (!data) return; // e.g. a status-only update

    if (payload.contentType === 'blog' && 'title' in data && !String(data.title ?? '').trim()) {
      throw new PluginVetoError('Blog posts need a title');
    }

    const { sourceField, length } = this.ctx.config<{ sourceField: string; length: number }>();
    const text = typeof data[sourceField] === 'string' ? data[sourceField].replace(/<[^>]+>/g, '') : '';
    if (text) data._excerpt = text.slice(0, Number(length) || 160);
  }
}
```

```ts title="excerpt.module.ts"
import { Module } from '@nestjs/common';
import { PluginContextModule } from '@nodepress/plugin-sdk';
import { ExcerptManifest } from './manifest';
import { ExcerptService } from './excerpt.service';

@Module({
  imports: [PluginContextModule.forPlugin(ExcerptManifest)],
  providers: [ExcerptService],
})
export class ExcerptModule {}
```

The bundled `word-count` and `seo-analyzer` plugins in `backend/src/plugins/` follow the same pattern and are good references.

## The manifest

| Key | Required | Meaning |
|---|---|---|
| `id` | yes | Unique id, kebab-case: lowercase letters, digits and `-`, 3 to 64 characters |
| `name` | yes | Display name |
| `version` | yes | Semver version, such as `1.2.0` |
| `description` | yes | One or two sentences for the Plugins page |
| `permissions` | yes | What the plugin needs; see [Permissions](#permissions). Can be `[]`. |
| `nodepress` | uploads | KodeCMS versions it works with, as a semver range (`^1.7.0`). On another version it's listed as **Incompatible** and stays off. |
| `author`, `homepage` | | Shown on the Plugins page |
| `category` | | `content`, `seo`, `analytics`, `security`, `integrations` or `utilities` |
| `icon` | | A [Lucide](https://lucide.dev/icons/) icon name, such as `FileText` |
| `configSchema` | | Settings fields; see [Settings](#settings) |
| `defaultConfig` | | Initial settings values |
| `adminModules` | | Admin modules the plugin adds to **Users → Permissions**; see [Adding API routes](#adding-api-routes) |
| `migrations` | | SQL that creates the plugin's own tables; see [Your own tables](#your-own-tables) |
| `adminPages` | | Screens the plugin adds to the admin sidebar; see [Admin pages](#admin-pages) |
| `browserApi` | | Route segments any website may call from the browser; see [Routes websites call](#routes-websites-call) |
| `licence` | | Makes it a paid plugin with a free trial; see [Paid plugins](#paid-plugins) |

An uploaded package has its manifest in `nodepress-plugin.json` with two more keys, `main` and `files`; see [Packaging an uploaded plugin](#packaging-an-uploaded-plugin).

## Permissions

A plugin declares what it does. The Plugins page shows the list to admins before they install it, and the plugin context refuses to subscribe to an event the manifest doesn't cover.

| Permission | Allows |
|---|---|
| `entries:read` | Subscribing to the after-create, after-update, after-publish and after-delete events |
| `entries:write` | Subscribing to before-create, before-update and before-publish, to change or reject entries |
| `entries:delete` | Subscribing to before-delete, to react to or veto deletion |
| `jobs:run` | Registering and queueing background jobs |
| `database` | Having its own tables (`migrations`, `ctx.db`) |
| `content-types:write` | Declares that it creates or changes content types |
| `media:read` | Declares that it reads media library items |
| `settings:read`, `settings:write` | Declares that it reads or changes install settings |
| `routes:public` | Declares that it exposes HTTP routes that need no login |
| `*` | Everything (the install review warns about it) |

The first four, and `database`, are enforced. Subscribing without the permission throws at startup:

```text
Plugin "excerpt" needs the "entries:write" permission to subscribe to "entry.beforeCreate" — add it to "permissions" in its manifest
```

The rest are not enforced by KodeCMS, because a plugin's code can reach the database and the network directly. Declare them anyway: they're how admins know what your plugin does. An uploaded package with an unknown permission name is refused.

## The plugin context

Import `PluginContextModule.forPlugin(manifest)` in your plugin's module, and inject the context with `@InjectPluginContext()` into any of its providers. The context is scoped to your plugin: hooks register under your id, you only see your own settings, and your job types are namespaced.

| Member | What it does |
|---|---|
| `ctx.id`, `ctx.manifest` | Your plugin's id and manifest |
| `ctx.logger` | A Nest `Logger` labelled `Plugin:<id>` |
| `ctx.isEnabled()` | Whether an admin has the plugin turned on right now |
| `ctx.config<T>()` | Current settings: `defaultConfig` merged with what the admin saved |
| `ctx.onConfigChange(fn)` | Calls `fn(config)` whenever an admin saves settings |
| `ctx.on(event, handler, { priority })` | Subscribes to an event. Lower priority runs first; default `10`. |
| `ctx.addFilter(name, handler, { priority })` | Adds a filter to a named pipeline |
| `ctx.jobs.register(type, handler)` | Registers a background job handler |
| `ctx.jobs.enqueue(type, payload, { delayMs, maxAttempts })` | Queues a job |
| `ctx.mcp.addTool(tool)` | Adds a tool for AI assistants at `/api/mcp` (see [below](#tools-for-ai-assistants)) |

Register hooks in `onModuleInit()`. When the plugin is turned off, its handlers are skipped automatically; you don't need to check `isEnabled()` in them.

## Hooks

Events fire around every entry write: create, update, publish and delete, from the admin, the public API, bulk actions, imports, releases and the scheduler. The full list, with payloads and which write paths fire them, is on [Hooks reference](/extending/hooks/).

- **Before-hooks** run before the write. Change `payload.data` **in place** (`payload.data.x = …`) to change what's saved; assigning a new object to `payload.data` has no effect on admin saves. Throw `PluginVetoError` to reject the write.
- **After-hooks** run once the write is done. Use them for side effects: notify a service, update a search index, queue a job.
- Handlers may be `async`. Each one has **5 seconds**; past that it's abandoned and logged.
- Any error other than a veto is logged and ignored, and the next handler runs. A broken plugin can't block saves.

## Rejecting a write

Throw `PluginVetoError` from a before-hook:

```ts
if (Number(payload.data?.price) < 0) {
  throw new PluginVetoError('Price cannot be negative');
}
```

The write doesn't happen, and the client gets `422`:

```json
{ "statusCode": 422, "error": "Rejected by plugin", "message": "Price cannot be negative", "plugin": "excerpt" }
```

In a bulk action, a veto on one entry stops the whole action. Only throw `PluginVetoError` from before-hooks: from an after-hook, the write has already happened, but the client would still get the `422`.

## Changing entry data

Keys your plugin adds to `payload.data` are stored with the entry and returned by the API like any field, though they aren't in the schema and don't show in the editor form.

- **Use `snake_case` keys.** Keys are lowercased on save, and spaces and hyphens become `_`, so `readingTime` would be stored as `readingtime`.
- **Prefix them** with `_` (as the bundled plugins do with `_word_count`) so they can't clash with a field someone adds later.
- On admin saves, before-hooks run before validation, so values you set for real schema fields must still be valid for those fields.

## Settings

`configSchema` turns into a settings form under **Configure** on the Plugins page.

| Key | Meaning |
|---|---|
| `name` | Settings key, read with `ctx.config().name` |
| `label` | Form label |
| `type` | `text`, `number`, `boolean`, `textarea`, `select` or `password` |
| `description` | Help text |
| `defaultValue` | Initial value |
| `options` | For `select`: `[{ "label": "…", "value": … }]` |
| `required` | Marks the field required |

`password` values are stored encrypted, never sent to the browser and never written to the audit log; the plugin reads them in plain text with `ctx.config()`. Read settings with `ctx.config()` when you need them rather than caching them at startup, or listen with `ctx.onConfigChange()`, because admins can change them at any time.

## Background jobs

For slow work, such as calling an external API after a publish, queue a job instead of doing it in the hook. Jobs need the `jobs:run` permission.

```ts
onModuleInit() {
  this.ctx.jobs.register('notify', async (payload) => {
    const res = await fetch('https://hooks.example.com/published', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`); // throw to retry
  });

  this.ctx.on(PluginEvents.ENTRY_AFTER_PUBLISH, (p: EntryLifecyclePayload) =>
    this.ctx.jobs.enqueue('notify', { id: p.id, slug: p.slug, contentType: p.contentType }),
  );
}
```

Job types are stored as `<plugin-id>.<type>` (`excerpt.notify`), so they can't clash with other plugins. A handler that throws is retried after 1 minute, then 10 minutes, up to `maxAttempts` (default 3). Admins see the queue under **Jobs**. Jobs queued while the plugin is off fail with a clear message instead of running.

## Adding API routes

Add Nest controllers to your module, or to sub-modules it imports:

```ts
import { Controller, Get } from '@nestjs/common';

@Controller('excerpt')
export class ExcerptController {
  @Get('status')
  status() {
    return { ok: true };
  }
}
```

The route is served under `/api`: `GET /api/excerpt/status`.

- **Routes are public unless you add a guard.** To require a KodeCMS login, use `@UseGuards(AuthGuard('jwt'))` from `@nestjs/passport`, the same guard the core uses; `req.user` then has `id`, `email` and `role`. Declare `routes:public` if any route needs no login.
- **To let admins decide who can use a route**, declare a module in the manifest and check it with `@Access`:

  ```ts
  // manifest
  adminModules: [{ key: 'excerpt', label: 'Excerpts', defaults: { editor: 'edit', contributor: 'view' } }],
  ```

  ```ts
  import { UseGuards, Post } from '@nestjs/common';
  import { AuthGuard } from '@nestjs/passport';
  import { Access, RolesGuard } from '@nodepress/plugin-sdk';

  @Controller('excerpt')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Access('excerpt', 'view')
  export class ExcerptController {
    @Post('rebuild')
    @Access('excerpt', 'edit')
    rebuild() { /* … */ }
  }
  ```

  While the plugin is on, the module is listed under **Plugins** on the permissions page with No access / View / Edit per role. Roles missing from `defaults` start at No access; admins always pass. Module keys are snake_case and must not clash with a core module. A nav item in the admin can name the same `module` to be hidden from roles without access.
- When the plugin is turned off, its routes answer `404`.
- Plugin routes take precedence over content type routes, so a route at `/api/products` would shadow a content type named `products`. Use your plugin id as the path prefix.

## Tools for AI assistants

A plugin can add tools to the site's [MCP server](/cli/mcp/) at `/api/mcp`. A tool doesn't run code with the caller's rights: it describes **one request to your plugin's own API**, which the server sends with the caller's API key or login. So your route's guards decide what each caller may see, exactly as over plain HTTP.

```ts
onModuleInit() {
  this.ctx.mcp.addTool({
    name: 'excerpt_list',                       // snake_case, unique
    description: 'List saved excerpts, newest first.',
    inputSchema: { type: 'object', properties: { page: { type: 'integer', minimum: 1 } } },
    request: (args) => ({ method: 'GET', path: '/api/excerpts', query: { page: args.page } }),
  });
}
```

- Tools are listed and callable only while the plugin is on.
- `path` must be a path on this server (`/api/…`); full URLs are refused, so a caller's key never leaves the site.
- Throw from `request()` to return a clear error for bad arguments, for example `throw new Error('Missing argument: id')`.
- Prefer read-only tools. If a tool changes data, make sure the route needs the right access.

## Using core services

A plugin often needs more than hooks: the signed-in user, the database, email, the site's settings. Take them from the plugin SDK, never from KodeCMS's own files. An uploaded plugin can't load those files at all, and the SDK is the list that stays stable between versions.

| From `@nodepress/plugin-sdk` | For |
|---|---|
| `PrismaService`, `PrismaModule` | The core database (read core tables; keep your own data in [your own tables](#your-own-tables)) |
| `JwtAuthGuard`, `OptionalJwtAuthGuard`, `RolesGuard`, `Roles`, `Access` | Routes for signed-in users, roles and [admin modules](#adding-api-routes) |
| `FullAccessKeyOrJwtGuard`, `ApiKeysModule` | Routes tools call with a full-access API key or a login |
| `AccessService` | What a role may view or edit |
| `ContentTypeService`, `ContentTypeModule`, `EntriesService`, `EntriesModule` | Creating content types and writing entries (hooks run as usual) |
| `MailService` | Sending email through the install's SMTP settings |
| `AppCacheService`, `AppCacheModule` | The shared cache (Redis when configured) |
| `RealtimeGateway` | Live events to the admin |
| `BrandService`, `readSeoSettings`, `readDesignSettings`, `DesignSettingsService`, `DesignModule` | The site's name and logo, its website address, and [Site design](/content/site-design/) |
| `PLUGIN_CONFIG_SAVER`, `PLUGIN_LICENCES`, `SECRET_MASK` | Lower-level settings and licence access, for plugins that manage them themselves |
| `env` | The server's settings, read-only |

Import the modules in your plugin's module and inject the services, as with any Nest module:

```ts title="notes.module.ts"
import { Module } from '@nestjs/common';
import { PluginContextModule, PrismaModule, EntriesModule } from '@nodepress/plugin-sdk';

@Module({
  imports: [PluginContextModule.forPlugin(NotesManifest), PrismaModule, EntriesModule],
  providers: [NotesService],
  controllers: [NotesController],
})
export class NotesModule {}
```

These are the real services, not copies: plugin code runs inside KodeCMS with its full rights, which is why the Plugins page shows admins what a plugin asks for before they install it.

## Your own tables

A plugin that keeps its own data (orders, bookings, votes) gets its own Postgres schema, `plugin_<id>`, created by the `migrations` in its manifest. It needs the `database` permission.

```ts title="manifest.ts"
export const NotesManifest: PluginManifest = {
  id: 'notes',
  // …
  permissions: ['database'],
  migrations: [
    { id: '001_notes', sql: 'CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())' },
    { id: '002_notes_pinned', sql: 'ALTER TABLE notes ADD COLUMN pinned boolean NOT NULL DEFAULT false' },
  ],
};
```

- Each migration runs once, in `id` order, before KodeCMS starts, inside a transaction with the plugin's schema as the search path, so plain table names work.
- Never edit a migration that has run: KodeCMS stores a checksum and refuses a changed one. Add a new migration instead.
- If a migration fails, only that plugin is switched off (the Plugins page shows why); the site starts normally.
- Deleting the plugin keeps its data, unless the admin chooses to delete it too.

Query through `ctx.db`, with `$1`, `$2`… for values. Never build SQL from strings.

```ts
const pinned = await this.ctx.db.query<{ id: number; body: string }>('SELECT id, body FROM notes WHERE pinned = $1', true);
await this.ctx.db.execute('UPDATE notes SET pinned = false WHERE id = $1', id);
await this.ctx.db.transaction(async (tx) => {
  await tx.execute('INSERT INTO notes (body) VALUES ($1)', 'First');
  await tx.execute('INSERT INTO notes (body) VALUES ($1)', 'Second');
});
```

## Admin pages

`adminPages` puts screens in the admin sidebar, under the plugin's name, at `/p/<plugin-id>/<path>`:

```ts title="manifest.ts"
adminModules: [{ key: 'notes', label: 'Notes', description: 'The team notes board', defaults: { editor: 'edit' } }],
adminPages: [
  { path: '', label: 'Notes', icon: 'StickyNote', module: 'notes', script: 'admin/notes.js' },
  { path: 'settings', label: 'Note settings', script: 'admin/settings.js', hidden: true },
],
```

| Key | Meaning |
|---|---|
| `path` | Address under `/p/<plugin-id>/`: `''` for the main page, or e.g. `settings` |
| `label` | Sidebar and page title |
| `icon` | A Lucide icon name, such as `StickyNote` |
| `module` | One of the plugin's `adminModules`: roles that can view it see the page. Without one, only admins do. |
| `script` | The page's file, relative to the package root (`admin/notes.js`) |
| `hidden` | Leave it out of the sidebar (reached through links) |

A page is one ES module with no imports of its own. Its default export receives the **admin kit** and returns a React component, so the page looks and behaves like the rest of the admin:

```js title="admin/notes.js"
export default function page(np) {
  const { React, ui, api, toast } = np;
  const h = React.createElement;

  return function Notes() {
    const [notes, setNotes] = React.useState([]);
    React.useEffect(() => {
      api.get('/notes').then((res) => setNotes(res.data)).catch((err) => toast.error(np.apiErrorMessage(err, 'Could not load notes')));
    }, []);
    return h(ui.Card, { className: 'p-4' }, notes.map((n) => h('p', { key: n.id }, n.body)));
  };
}
```

The kit has `React`, `ui` (buttons, inputs, cards, tables, tabs, dialogs, selects…), `icons`, `api` (the admin's API client, signed in as the current user), `toast`, `apiErrorMessage`, `Link`, `navigate`, `href(path)` for the plugin's own pages, and `plugin`, `page` and `user`. Pages are served only while the plugin is on, and only to users allowed to see them. They run with the signed-in user's rights, so protect the routes they call with guards as usual.

Write pages in TSX if you like, with `import type` only, and compile each to one ES module (`module: ES2020`, `jsx: React`).

## Routes websites call

API routes are closed to other websites' browsers by default (CORS). A plugin whose routes a public website calls directly, such as a shop's cart, lists their first path segment in `browserApi`:

```ts
browserApi: ['shop'], // /api/shop/… answers any website
```

Those routes answer every origin, without cookies or login headers, while the plugin is on. Use it only for public, token-based APIs, never for anything that needs a login. A segment that isn't one of the plugin's own controllers is ignored.

## Paid plugins

A manifest `licence` makes the plugin paid:

```ts
licence: { required: true, trialDays: 14, purchaseUrl: 'https://example.com/buy' },
```

- **Trial.** The free days start the first time an admin turns the plugin on. The Plugins page shows the trial, where to buy, and a field for the key.
- **Checking keys.** Register how keys are checked, usually a call to your licence server. Throw when the server can't be reached: KodeCMS then keeps the last answer.

  ```ts
  this.ctx.licence.verifyWith(async (key) => {
    const res = await fetch('https://licences.example.com/check', { method: 'POST', body: JSON.stringify({ key, site: process.env.SITE_URL }) });
    if (!res.ok) throw new Error('Licence server unreachable');
    const r = await res.json();
    return { valid: r.valid, expiresAt: r.expiresAt, tier: r.plan, message: r.valid ? `Licensed to ${r.customer}` : 'Key not recognised' };
  });
  ```

- **Daily check.** KodeCMS checks the stored key once a day and when it changes. `ctx.licence.status()` gives the result (`trial`, `valid`, `expiring`, `expired`, `invalid` or `unverified`); `onChange()` tells you when it changes.
- **What a licence controls.** Only updates (a newer version of the package can't be uploaded without a valid key) and a reminder banner for admins. **Never stop the plugin from working because of the licence**, and never block the site's visitors: an expired trial must leave the site running.

The key is stored encrypted. It's never included in a site export.

## Packaging an uploaded plugin

An uploaded plugin is a zip with this layout:

```text
nodepress-plugin.json   the manifest
dist/index.js           the entry file ("main")
dist/…                  the rest of your compiled code
admin/…                 admin page scripts, if any (add "admin" to "files")
node_modules/…          your own runtime dependencies, if any
README.md               optional; README, LICENSE and CHANGELOG files are included automatically
nodepress-plugin.sig    the signature, added by `plugin pack --key`
```

```json title="nodepress-plugin.json"
{
  "id": "excerpt",
  "name": "Auto Excerpt",
  "version": "1.0.0",
  "description": "Stores a short excerpt of the body on every entry.",
  "author": "Acme",
  "nodepress": "^1.7.0",
  "permissions": ["entries:write"],
  "configSchema": [
    { "name": "sourceField", "label": "Field to excerpt", "type": "text", "defaultValue": "body", "required": true }
  ],
  "defaultConfig": { "sourceField": "body", "length": 160 },
  "main": "dist/index.js",
  "files": ["dist"]
}
```

- `main` is the entry file (default `dist/index.js`). `files` lists what to put in the zip (default `["dist"]`).
- The entry file must export `module` (your Nest module) and `manifest`, either as named CommonJS exports or on `default`:

  ```ts title="src/index.ts"
  export { ExcerptModule as module } from './excerpt.module';
  export { ExcerptManifest as manifest } from './manifest';
  ```

- The exported `manifest` must have the same `id`, `version` and `permissions` as `nodepress-plugin.json`, or the plugin isn't loaded. Its `migrations`, `adminModules`, `adminPages` and `browserApi` are read from the exported `manifest`, not the JSON file.
- Import everything from KodeCMS through `@nodepress/plugin-sdk` (see [Using core services](#using-core-services)). A `require` of any other KodeCMS file fails when the package loads.
- Compile to CommonJS with decorators enabled (`experimentalDecorators` and `emitDecoratorMetadata` in `tsconfig.json`), as for any Nest code.

**Dependencies.** The running server provides `@nodepress/plugin-sdk`, every `@nestjs/*` package, `@prisma/client`, `rxjs`, `reflect-metadata`, `class-validator` and `class-transformer`. A plugin always gets the server's copies, even if it bundles its own, so leave them out of the zip and mark them as peer or dev dependencies. Anything else your code needs goes in the zip's `node_modules`.

`@nodepress/plugin-sdk` isn't published to npm; it's resolved to the server's plugin SDK at runtime. For TypeScript, declare it in your project (for example a `declare module '@nodepress/plugin-sdk';` file) or copy the types from `backend/src/plugin/` in the KodeCMS repository.

To build the zip and sign it, see [Publishing plugins](/extending/publishing-plugins/).

## Registering a bundled plugin

For a plugin that lives in your own KodeCMS code, put it in `backend/src/plugins/<id>/`, import the SDK from `../../plugin/plugin-sdk`, and add it to `ENABLED_PLUGINS`:

```ts title="backend/src/plugin/plugins.config.ts"
import { ExcerptManifest, ExcerptModule } from '../plugins/excerpt';

export const ENABLED_PLUGINS = [
  { manifest: WordCountManifest, module: WordCountModule },
  { manifest: SeoAnalyzerManifest, module: SeoAnalyzerModule },
  { manifest: ExcerptManifest, module: ExcerptModule },
];
```

Bundled plugins are enabled on first start. They could import anything from the core, but take what they need from the plugin SDK anyway: then the same code can later ship as an uploaded package. They can't be deleted from the admin, and an upload can't use a bundled plugin's id.

## Testing it

1. Turn the plugin on under **Plugins** and save an entry. Changes from before-hooks show up in the entry's data in the API response.
2. Check the server log for lines from `Plugin:<id>` and for hook errors, which are logged with the plugin's id.
3. `GET /api/plugins/hooks` lists the events that have handlers.
