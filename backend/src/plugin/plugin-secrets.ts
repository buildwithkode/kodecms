import { open, seal } from '../common/secret-box';
import type { PluginManifest } from './plugin.registry';

/** What the admin is shown in place of a password-type plugin setting. */
export const SECRET_MASK = '••••••••';

/**
 * Password-type plugin settings (API keys, webhook secrets) are stored sealed
 * with common/secret-box.ts and opened when loaded, so plugins and the
 * settings form keep working with plain values while the database only ever
 * holds ciphertext. Everything else in a plugin's config is stored as is.
 */
const SEALED = 'enc:v1:';

/** Names of a manifest's password-type settings. */
export function secretKeys(manifest: Pick<PluginManifest, 'configSchema'>): Set<string> {
  return new Set((manifest.configSchema ?? []).filter((f) => f.type === 'password').map((f) => f.name));
}

const isSealed = (v: unknown) => typeof v === 'string' && v.startsWith(SEALED);

/** The config as it should be stored: each non-empty secret sealed (already sealed ones kept). */
export function sealPluginConfig(manifest: Pick<PluginManifest, 'configSchema'>, config: Record<string, any>): Record<string, any> {
  const secret = secretKeys(manifest);
  if (!secret.size) return { ...config };
  return Object.fromEntries(
    Object.entries(config ?? {}).map(([k, v]) =>
      [k, secret.has(k) && typeof v === 'string' && v !== '' && !isSealed(v) ? seal(v) : v]),
  );
}

/**
 * The config as plugins see it: sealed secrets opened. One that can't be
 * opened (the settings secret changed) reads as empty — "not set" — and has to
 * be entered again, like the email and storage passwords.
 */
export function openPluginConfig(manifest: Pick<PluginManifest, 'configSchema'>, config: Record<string, any>): Record<string, any> {
  return Object.fromEntries(
    Object.entries(config ?? {}).map(([k, v]) => [k, isSealed(v) ? open(v) ?? '' : v]),
  );
}

/** Does stored config still hold a secret in plain text (saved before sealing existed)? */
export function hasPlainSecrets(manifest: Pick<PluginManifest, 'configSchema'>, config: Record<string, any>): boolean {
  const secret = secretKeys(manifest);
  return Object.entries(config ?? {}).some(([k, v]) => secret.has(k) && typeof v === 'string' && v !== '' && !isSealed(v));
}
