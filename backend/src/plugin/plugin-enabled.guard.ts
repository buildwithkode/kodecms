import { CanActivate, ExecutionContext, Injectable, NotFoundException, Type } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { PluginRegistry } from './plugin.registry';

/** Which plugin each controller class belongs to (filled at boot by PluginModule). */
@Injectable()
export class PluginRouteOwners {
  private readonly owners = new Map<Type<any>, string>();

  set(controller: Type<any>, pluginId: string) {
    this.owners.set(controller, pluginId);
  }

  get(controller: Type<any>): string | undefined {
    return this.owners.get(controller);
  }

  /**
   * The first path segment of every plugin controller (`notes` for
   * `@Controller('notes')`), lowercased. Content types can't take these
   * names: a plugin's routes register before the `/:type` wildcard and would
   * hide the content type's public API.
   */
  pathPrefixes(): string[] {
    const prefixes = new Set<string>();
    for (const controller of this.owners.keys()) {
      const raw = Reflect.getMetadata(PATH_METADATA, controller) as string | string[] | undefined;
      for (const path of Array.isArray(raw) ? raw : [raw ?? '']) {
        const first = path.replace(/^\/+/, '').split('/')[0].toLowerCase();
        if (first && !first.startsWith(':')) prefixes.add(first);
      }
    }
    return [...prefixes];
  }

  /**
   * The `browserApi` segments of enabled plugins that really are their own
   * routes (see PluginManifest.browserApi) — the paths open to every website.
   */
  browserApiPrefixes(registry: PluginRegistry): string[] {
    const open = new Set<string>();
    for (const plugin of registry.getAll()) {
      if (!plugin.enabled || !plugin.manifest.browserApi?.length) continue;
      const own = new Set<string>();
      for (const [controller, id] of this.owners) {
        if (id !== plugin.manifest.id) continue;
        const raw = Reflect.getMetadata(PATH_METADATA, controller) as string | string[] | undefined;
        for (const path of Array.isArray(raw) ? raw : [raw ?? '']) own.add(path.replace(/^\/+/, '').split('/')[0].toLowerCase());
      }
      for (const segment of plugin.manifest.browserApi) {
        const s = String(segment).toLowerCase();
        if (own.has(s)) open.add(s);
      }
    }
    return [...open];
  }

  /** Controller → plugin id pairs (for the Plugins page / tests). */
  entries(): Array<[string, string]> {
    return [...this.owners].map(([c, id]) => [c.name, id]);
  }
}

/**
 * Global guard: routes of a disabled (or incompatible) plugin answer 404, as if
 * the plugin weren't installed. Turning a plugin off in the admin therefore
 * really turns off its HTTP API — checkout, webhooks and all.
 */
@Injectable()
export class PluginEnabledGuard implements CanActivate {
  constructor(
    private readonly owners: PluginRouteOwners,
    private readonly registry: PluginRegistry,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const pluginId = this.owners.get(context.getClass());
    if (pluginId && !this.registry.isEnabled(pluginId)) {
      throw new NotFoundException(`Plugin "${pluginId}" is disabled`);
    }
    return true;
  }
}
