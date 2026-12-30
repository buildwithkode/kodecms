/**
 * Injection tokens shared by the plugin system, in a file with no imports so
 * plugin-context.ts can use them without importing PluginService (that would
 * close the loop plugin-context → plugin.service → plugin-loader → plugin-sdk
 * → plugin-context, leaving the SDK's exports undefined while it loads).
 */

/** Saves a plugin's settings the way the admin form does: `{ updatePluginConfig(id, changes, by) }`. */
export const PLUGIN_CONFIG_SAVER = Symbol('NODEPRESS_PLUGIN_CONFIG_SAVER');

export interface PluginConfigSaver {
  updatePluginConfig(id: string, config: Record<string, any>, userEmail?: string): Promise<unknown>;
}

/** The core's licence store (PluginLicenceService): see plugin-licence.ts. */
export const PLUGIN_LICENCES = Symbol('NODEPRESS_PLUGIN_LICENCES');

export interface PluginLicenceStore {
  register(id: string, verifier: (key: string) => Promise<any>, hooks?: { onRelease?: (key: string) => Promise<void> | void }): void;
  status(id: string): any;
  onChange(id: string, fn: (status: any) => void): () => void;
  key(id: string): string | null;
  setKey(id: string, key: string, by?: string): Promise<any>;
  removeKey(id: string, by?: string): Promise<any>;
}
