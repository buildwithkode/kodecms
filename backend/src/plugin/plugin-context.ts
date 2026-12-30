import { DynamicModule, Inject, Logger, Module } from '@nestjs/common';
import { PluginRegistry, PluginManifest } from './plugin.registry';
import { PluginHookBus, HookHandler, FilterHandler } from './plugin-hook-bus';
import { EVENT_PERMISSIONS } from './plugin-permissions';
import { JobsService, JobHandler, EnqueueOptions } from '../jobs/jobs.service';
import { registerPluginMcpTool, PluginMcpTool } from '../mcp/mcp-plugin-tools';
import { PLUGIN_CONFIG_SAVER, PLUGIN_LICENCES, PluginConfigSaver, PluginLicenceStore } from './plugin-tokens';
import type { LicenceHooks, LicenceStatus, LicenceVerifier } from './plugin-licence';
import { PrismaService } from '../prisma/prisma.service';
import { pluginSchemaName, quoteIdent } from './plugin-migrations';

/** Injection token for a plugin's own PluginContext. */
export const PLUGIN_CONTEXT = Symbol('NODEPRESS_PLUGIN_CONTEXT');
const PLUGIN_MANIFEST = Symbol('NODEPRESS_PLUGIN_MANIFEST');

/** `@InjectPluginContext() ctx: PluginContext` in a plugin's providers. */
export const InjectPluginContext = () => Inject(PLUGIN_CONTEXT);

export interface PluginLicence {
  /** How keys are checked, usually a call to the seller's licence server. Throw when it can't be reached. */
  verifyWith(verifier: LicenceVerifier, hooks?: LicenceHooks): void;
  /** The current status, or null when the manifest asks for no licence. */
  status(): LicenceStatus | null;
  /** Called after every change (key added or removed, daily check). Returns an unsubscribe function. */
  onChange(listener: (status: LicenceStatus) => void): () => void;
  /** The stored key (e.g. to download updates), or null. */
  key(): string | null;
  /** Store a key, checked with verifyWith's verifier (a rejected key throws). For a plugin's own settings screen or moving an old key over. */
  setKey(key: string): Promise<LicenceStatus>;
  removeKey(): Promise<LicenceStatus>;
}

/** Queries against a plugin's own tables. Unqualified names resolve to its schema first. */
export interface PluginDbQueries {
  /** Rows of a SELECT (or of a statement with RETURNING). Use $1, $2… for values — never string-build SQL. */
  query<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T[]>;
  /** Run a statement; resolves to the number of rows it changed. */
  execute(sql: string, ...params: unknown[]): Promise<number>;
}

/** A plugin's own tables, created by its manifest's migrations (needs the `database` permission). */
export interface PluginDatabase extends PluginDbQueries {
  /** The plugin's Postgres schema, e.g. "plugin_my_plugin". */
  readonly schema: string;
  /** A fully qualified, quoted table name, e.g. "plugin_my_plugin"."notes". */
  table(name: string): string;
  /** Several queries in one transaction: all or nothing. */
  transaction<T>(fn: (tx: PluginDbQueries) => Promise<T>): Promise<T>;
}

export interface HookOptions {
  /** Lower runs earlier. Default 10. */
  priority?: number;
}

/**
 * Everything a plugin talks to the core through, scoped to that plugin:
 * hooks and filters are registered under its id (no self-declared ids), it
 * only sees its own settings, and its jobs are namespaced.
 */
export interface PluginContext {
  readonly id: string;
  readonly manifest: PluginManifest;
  readonly logger: Logger;
  /** Is the plugin currently enabled (admins can toggle it at runtime)? */
  isEnabled(): boolean;
  /** This plugin's settings (manifest defaults merged with what the admin saved). */
  config<T extends Record<string, any> = Record<string, any>>(): T;
  /** Called with the new settings whenever an admin saves them. */
  onConfigChange(listener: (config: Record<string, any>) => void): void;
  /**
   * Save some of this plugin's own settings (e.g. a licence key it was given),
   * the same way the admin's settings form does: password-type values are
   * stored sealed, the change is audited, and onConfigChange listeners run.
   * Resolves to the settings as the plugin now sees them.
   */
  saveConfig(changes: Record<string, any>): Promise<Record<string, any>>;
  /**
   * Subscribe to a core event (see PluginEvents). Needs the matching permission
   * in the manifest — e.g. entry.beforeCreate needs `entries:write` — or this
   * throws at startup. Throw PluginVetoError from a before-hook to reject the write.
   */
  on<T = any>(event: string, handler: HookHandler<T>, options?: HookOptions): void;
  /** Add a filter to a named pipeline (see core docs for the filters the core applies). */
  addFilter<T = any>(name: string, handler: FilterHandler<T>, options?: HookOptions): void;
  /**
   * The plugin's licence (manifest `licence: { required: true }`). Register how
   * keys are checked with verifyWith(); read status() for admin messages only —
   * never stop the plugin from working because of it (see plugin-licence.ts).
   */
  readonly licence: PluginLicence;
  /** The plugin's own tables (see `migrations` in the manifest). Needs `database`. */
  readonly db: PluginDatabase;
  /** Background jobs, namespaced as "<plugin-id>.<type>". Needs `jobs:run`. */
  readonly jobs: {
    register(type: string, handler: JobHandler): void;
    enqueue(type: string, payload: Record<string, any>, options?: EnqueueOptions): Promise<number>;
  };
  /**
   * Add tools for AI assistants at POST /api/mcp, shown only while the plugin is
   * on. A tool describes one request to the plugin's own API; it is sent with the
   * caller's credentials, so the route's guards decide what the caller may see.
   */
  readonly mcp: {
    addTool(tool: PluginMcpTool): void;
  };
}

class PluginContextImpl implements PluginContext {
  readonly logger: Logger;
  readonly jobs: PluginContext['jobs'];
  readonly mcp: PluginContext['mcp'];

  constructor(
    readonly manifest: PluginManifest,
    private readonly registry: PluginRegistry,
    private readonly hookBus: PluginHookBus,
    jobsService: JobsService | null,
    private readonly plugins: PluginConfigSaver | null = null,
    private readonly prisma: PrismaService | null = null,
    private readonly licences: PluginLicenceStore | null = null,
  ) {
    this.logger = new Logger(`Plugin:${manifest.id}`);
    const jobType = (type: string) => `${manifest.id}.${type}`;
    const needJobs = () => {
      this.requirePermission('jobs:run', 'use background jobs');
      if (!jobsService) throw new Error('The job queue is not available');
      return jobsService;
    };
    this.jobs = {
      register: (type, handler) =>
        needJobs().registerHandler(jobType(type), async (payload, job) => {
          // A disabled plugin's queued jobs fail with a clear reason instead of running.
          if (!this.isEnabled()) throw new Error(`Plugin "${manifest.id}" is disabled`);
          return handler(payload, job);
        }),
      enqueue: (type, payload, options) => needJobs().enqueue(jobType(type), payload, options),
    };
    this.mcp = { addTool: (tool) => registerPluginMcpTool(manifest.id, () => this.isEnabled(), tool) };
  }

  get id() {
    return this.manifest.id;
  }

  get licence(): PluginLicence {
    const store = this.licences;
    const id = this.id;
    return {
      verifyWith: (verifier, hooks) => { store?.register(id, verifier, hooks); },
      status: () => store?.status(id) ?? null,
      onChange: (listener) => store?.onChange(id, listener) ?? (() => undefined),
      key: () => store?.key(id) ?? null,
      setKey: async (key) => {
        if (!store) throw new Error('Licences are not available');
        return store.setKey(id, key, `plugin:${id}`);
      },
      removeKey: async () => {
        if (!store) throw new Error('Licences are not available');
        return store.removeKey(id, `plugin:${id}`);
      },
    };
  }

  private database?: PluginDatabase;

  get db(): PluginDatabase {
    this.requirePermission('database', 'use its own database tables');
    if (!this.prisma) throw new Error('The database is not available');
    return (this.database ??= makePluginDatabase(this.prisma, pluginSchemaName(this.id)));
  }

  isEnabled() {
    return this.registry.isEnabled(this.id);
  }

  config<T extends Record<string, any>>(): T {
    return this.registry.getConfig(this.id) as T;
  }

  onConfigChange(listener: (config: Record<string, any>) => void) {
    this.registry.onConfigChange(this.id, listener);
  }

  async saveConfig(changes: Record<string, any>) {
    if (!this.plugins) throw new Error('Plugin settings can only be saved while the app is running');
    await this.plugins.updatePluginConfig(this.id, changes, `plugin:${this.id}`);
    return this.config();
  }

  on<T>(event: string, handler: HookHandler<T>, options: HookOptions = {}) {
    const permission = EVENT_PERMISSIONS[event];
    if (permission) this.requirePermission(permission, `subscribe to "${event}"`);
    this.hookBus.on(event, handler, options.priority ?? 10, this.id, permission);
  }

  addFilter<T>(name: string, handler: FilterHandler<T>, options: HookOptions = {}) {
    this.hookBus.addFilter(name, handler, options.priority ?? 10, this.id);
  }

  private requirePermission(permission: string, what: string) {
    const declared = this.manifest.permissions || [];
    if (!declared.includes(permission) && !declared.includes('*')) {
      throw new Error(
        `Plugin "${this.id}" needs the "${permission}" permission to ${what} — add it to "permissions" in its manifest`,
      );
    }
  }
}

/**
 * Every call runs in a transaction that first sets `search_path` to the plugin's
 * schema (then public), so plugins write `SELECT * FROM notes`, not the
 * qualified name. A single query costs one short transaction; group related
 * writes with transaction(). Exported for tests.
 */
export function makePluginDatabase(prisma: PrismaService, schema: string): PluginDatabase {
  const scoped = <T>(fn: (tx: PluginDbQueries) => Promise<T>) =>
    prisma.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO ${quoteIdent(schema)}, public`);
      return fn({
        query: (sql, ...params) => tx.$queryRawUnsafe(sql, ...params),
        execute: (sql, ...params) => tx.$executeRawUnsafe(sql, ...params),
      });
    });
  return {
    schema,
    table: (name) => `${quoteIdent(schema)}.${quoteIdent(name)}`,
    query: (sql, ...params) => scoped((tx) => tx.query(sql, ...params)),
    execute: (sql, ...params) => scoped((tx) => tx.execute(sql, ...params)),
    transaction: (fn) => scoped(fn),
  };
}

/**
 * Import in a plugin's module to get its PluginContext:
 *
 * @example
 *   @Module({
 *     imports: [PluginContextModule.forPlugin(MyPluginManifest)],
 *     providers: [MyPluginService],
 *   })
 *   export class MyPluginModule {}
 *
 *   @Injectable()
 *   export class MyPluginService implements OnModuleInit {
 *     constructor(@InjectPluginContext() private readonly ctx: PluginContext) {}
 *     onModuleInit() {
 *       this.ctx.on(PluginEvents.ENTRY_BEFORE_CREATE, (p) => { … });
 *     }
 *   }
 */
@Module({})
export class PluginContextModule {
  static forPlugin(manifest: PluginManifest): DynamicModule {
    return {
      module: PluginContextModule,
      providers: [
        // The manifest is module metadata (not just a closure), so each plugin's
        // forPlugin() is a distinct module — Nest dedupes identical dynamic modules.
        { provide: PLUGIN_MANIFEST, useValue: manifest },
        {
          provide: PLUGIN_CONTEXT,
          inject: [PLUGIN_MANIFEST, PluginRegistry, PluginHookBus, { token: JobsService, optional: true }, { token: PLUGIN_CONFIG_SAVER, optional: true }, { token: PrismaService, optional: true }, { token: PLUGIN_LICENCES, optional: true }],
          useFactory: (m: PluginManifest, registry: PluginRegistry, hookBus: PluginHookBus, jobs: JobsService | null, plugins: PluginConfigSaver | null, prisma: PrismaService | null, licences: PluginLicenceStore | null) =>
            new PluginContextImpl(m, registry, hookBus, jobs ?? null, plugins ?? null, prisma ?? null, licences ?? null),
        },
      ],
      exports: [PLUGIN_CONTEXT],
    };
  }
}
