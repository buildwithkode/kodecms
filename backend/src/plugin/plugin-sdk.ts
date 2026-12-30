/**
 * KodeCMS Plugin SDK
 *
 * Import everything you need to build a KodeCMS plugin from this single entry point.
 *
 * @example
 * import { PluginManifest, PluginEvents, PluginContextModule, InjectPluginContext, PluginContext } from 'src/plugin/plugin-sdk';
 */

// Plugin metadata & registry types
export type { PluginManifest, PluginConfigField, RegisteredPlugin } from './plugin.registry';
export { PluginRegistry } from './plugin.registry';

// Plugin Hook Bus & filter types
export { PluginHookBus } from './plugin-hook-bus';
export type { HookHandler, FilterHandler, RegisteredHook, RegisteredFilter } from './plugin-hook-bus';

// Lifecycle event names and payload types
export { PluginEvents } from './plugin.events';
export type { PluginEventName, EntryLifecyclePayload } from './plugin.events';
export type { EntryEventSource } from './plugin.events';

// A plugin's scoped handle on the core — prefer this over injecting PluginHookBus/PluginRegistry
export { PluginContextModule, InjectPluginContext, PLUGIN_CONTEXT } from './plugin-context';
export type { PluginContext, HookOptions, PluginDatabase, PluginDbQueries } from './plugin-context';
export type { PluginMcpTool, PluginMcpRequest } from '../mcp/mcp-plugin-tools';

// Throw from a before-hook to reject the write (HTTP 422)
export { PluginVetoError, isPluginVeto } from './plugin-veto.error';

// Permissions a manifest can declare
export { PLUGIN_PERMISSIONS, EVENT_PERMISSIONS } from './plugin-permissions';
export type { PluginPermission } from './plugin-permissions';

// Module access for plugin routes: declare `adminModules` in the manifest, then
// @UseGuards(AuthGuard('jwt'), RolesGuard) + @Access('<module>', 'view' | 'edit')
export { Access } from '../auth/decorators/access.decorator';
export { RolesGuard } from '../auth/guards/roles.guard';
export type { AccessLevel } from '../roles/access-modules';

// ── Core services ────────────────────────────────────────────────────────────
// Uploaded plugins can't import KodeCMS's internal files: everything they use
// from the core comes from here. Inject the services in your providers and
// import the modules in your plugin module, as for any Nest module.
// Plugin code runs inside KodeCMS with its full rights: these are the real
// services, not copies.

// Database (Prisma) and the plugin's own tables
export { PrismaService } from '../prisma/prisma.service';
export { PrismaModule } from '../prisma/prisma.module';
export type { PluginMigration } from './plugin-migrations';

// Signed-in users, roles and API keys on plugin routes
export { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
export { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
export { Roles } from '../auth/decorators/roles.decorator';
export type { UserRole } from '../auth/decorators/roles.decorator';
export { FullAccessKeyOrJwtGuard } from '../api-keys/full-access-key-or-jwt.guard';
export { ApiKeysModule } from '../api-keys/api-keys.module';
export { AccessService } from '../roles/access.service';

// Content: content types and entries
export { ContentTypeService } from '../content-type/content-type.service';
export { ContentTypeModule } from '../content-type/content-type.module';
export { EntriesService } from '../entries/entries.service';
export { EntriesModule } from '../entries/entries.module';

// Email, cache, live events
export { MailService } from '../mail/mail.service';
export { AppCacheService } from '../cache/app-cache.service';
export { AppCacheModule } from '../cache/cache.module';
export { RealtimeGateway } from '../realtime/realtime.gateway';

// Site settings: brand, SEO (website address), Site design
export { BrandService } from '../brand/brand.service';
export type { Brand } from '../brand/brand.service';
export { readSeoSettings } from '../seo/seo-settings';
export type { SeoSettings } from '../seo/seo-settings';
export { readDesignSettings, DESIGN_RADII, DesignSettingsService } from '../design/design-settings';
export type { DesignSettings } from '../design/design-settings';
export { DesignModule } from '../design/design.module';

// Plugin settings and licences
export { SECRET_MASK } from './plugin-secrets';
export { PLUGIN_CONFIG_SAVER, PLUGIN_LICENCES } from './plugin-tokens';
export type { PluginConfigSaver, PluginLicenceStore } from './plugin-tokens';
export type { LicenceCheck, LicenceStatus } from './plugin-licence';

// The server's settings (read-only) and the raw body kept for webhook signatures
export { env } from '../config/env';
export type { WithRawBody } from '../common/raw-body';
