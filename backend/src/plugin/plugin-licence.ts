import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { open, seal } from '../common/secret-box';
import { PluginRegistry } from './plugin.registry';

/**
 * Licences for paid plugins. A manifest asks for one with
 *
 *   licence: { required: true, trialDays: 14, purchaseUrl: 'https://…' }
 *
 * and the plugin checks keys itself — against its seller's licence server —
 * by registering a verifier: `ctx.licence.verifyWith(async (key) => ({ valid, expiresAt, tier, message }))`.
 * The core stores the key (sealed), runs the check when the key is entered and
 * once a day, works out the state, and shows it on the Plugins page.
 *
 * THE RULE: a licence only ever affects the admin — a reminder banner, and
 * uploads of newer versions are refused. It never stops a plugin from running
 * or being turned on, so a shop keeps selling whatever the licence says.
 * Plugins that read `ctx.licence.status()` must follow the same rule.
 *
 * Without a key a plugin runs a free trial (`trialDays`, default 14) from the
 * first time it is turned on. A licence server that can't be reached never
 * downgrades a key: the last answer stands and the error is shown.
 */
export interface PluginLicenceSpec {
  /** Ask for a licence key. */
  required: boolean;
  /** Free days before a key is needed (counted from the first time it's turned on). Default 14; 0 = no trial. */
  trialDays?: number;
  /** Where to buy a key (shown on the Plugins page). */
  purchaseUrl?: string;
}

/** What a plugin's verifier answers for a key. Throw when the licence server can't be reached. */
export interface LicenceCheck {
  valid: boolean;
  /** ISO date; none = never expires. */
  expiresAt?: string | null;
  /** e.g. 'starter' | 'pro' | 'agency'. */
  tier?: string | null;
  /** Shown to admins, e.g. "Licensed to example.com". */
  message?: string | null;
}

export type LicenceVerifier = (key: string) => Promise<LicenceCheck>;

/** Optional hooks next to a verifier. */
export interface LicenceHooks {
  /**
   * A key stopped being used here: removed, or replaced by another one. For
   * freeing this site's seat at the seller. Errors are logged, never thrown.
   */
  onRelease?: (key: string) => Promise<void> | void;
}

export type LicenceState =
  | 'valid' // a key the seller confirmed
  | 'expiring' // valid, ends within EXPIRING_DAYS
  | 'trial' // no key yet, trial running
  | 'expired' // key expired, or trial over without a key
  | 'invalid' // the seller rejected the stored key (e.g. refunded, moved)
  | 'unverified'; // a key that couldn't be checked yet

export interface LicenceStatus {
  state: LicenceState;
  message: string;
  hasKey: boolean;
  /** Last 4 characters of the key, for recognising it. */
  keyHint: string | null;
  expiresAt: string | null;
  tier: string | null;
  trialEndsAt: string | null;
  /** Whole days left in the trial or until expiry, when that applies. */
  daysLeft: number | null;
  checkedAt: string | null;
  lastError: string | null;
  purchaseUrl: string | null;
  /** Whether newer versions may be installed. Running is never affected. */
  updatesAllowed: boolean;
}

/** What is stored in installed_plugins.licence. */
export interface StoredLicence {
  valid: boolean;
  expiresAt: string | null;
  tier: string | null;
  message: string | null;
  checkedAt: string;
  lastError?: string | null;
}

export const DEFAULT_TRIAL_DAYS = 14;
export const EXPIRING_DAYS = 14;
const DAY = 86_400_000;
const VERIFY_TIMEOUT_MS = 15_000;

const daysUntil = (when: number, now: number) => Math.max(0, Math.ceil((when - now) / DAY));

/** The licence state from what is stored. Pure; exported for tests. */
export function licenceStatus(
  spec: PluginLicenceSpec,
  row: { key: string | null; stored: StoredLicence | null; trialStartedAt: Date | null },
  now = Date.now(),
): LicenceStatus {
  const trialDays = Math.max(0, spec.trialDays ?? DEFAULT_TRIAL_DAYS);
  const base = {
    hasKey: !!row.key,
    keyHint: row.key ? row.key.slice(-4) : null,
    expiresAt: row.stored?.expiresAt ?? null,
    tier: row.stored?.tier ?? null,
    trialEndsAt: null as string | null,
    daysLeft: null as number | null,
    checkedAt: row.stored?.checkedAt ?? null,
    lastError: row.stored?.lastError ?? null,
    purchaseUrl: spec.purchaseUrl ?? null,
  };
  const out = (state: LicenceState, message: string, extra: Partial<LicenceStatus> = {}): LicenceStatus => ({
    ...base,
    state,
    message,
    updatesAllowed: state === 'valid' || state === 'expiring' || state === 'trial' || state === 'unverified',
    ...extra,
  });

  if (row.key) {
    const s = row.stored;
    if (!s) return out('unverified', 'The licence key will be checked as soon as the plugin is running.');
    if (!s.valid) return out('invalid', s.message || 'The seller says this licence key is not valid.');
    const ends = s.expiresAt ? Date.parse(s.expiresAt) : NaN;
    if (!Number.isNaN(ends)) {
      if (ends <= now) return out('expired', 'The licence has expired. Renew it to get updates.', { daysLeft: 0 });
      if (ends - now <= EXPIRING_DAYS * DAY) {
        return out('expiring', s.message || 'The licence ends soon.', { daysLeft: daysUntil(ends, now) });
      }
    }
    return out('valid', s.message || 'Licensed.');
  }

  if (trialDays === 0) return out('expired', 'This plugin needs a licence key for updates.');
  const start = row.trialStartedAt?.getTime() ?? now;
  const ends = start + trialDays * DAY;
  if (ends > now) {
    return out('trial', `Free trial: ${daysUntil(ends, now)} of ${trialDays} days left.`, {
      trialEndsAt: new Date(ends).toISOString(),
      daysLeft: daysUntil(ends, now),
    });
  }
  return out('expired', 'The free trial has ended. Add a licence key to get updates — the plugin keeps working.', {
    trialEndsAt: new Date(ends).toISOString(),
    daysLeft: 0,
  });
}

const clean = (s: unknown, max: number) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, max) : null);

/** A verifier's answer, made safe to store. */
function normalise(check: LicenceCheck): Omit<StoredLicence, 'checkedAt'> {
  const expires = clean(check?.expiresAt, 40);
  return {
    valid: check?.valid === true,
    expiresAt: expires && !Number.isNaN(Date.parse(expires)) ? new Date(expires).toISOString() : null,
    tier: clean(check?.tier, 40),
    message: clean(check?.message, 300),
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

interface Row {
  key: string | null;
  stored: StoredLicence | null;
  trialStartedAt: Date | null;
}

/** The .env name for a key given at project creation: my-shop → PLUGIN_LICENCE_MY_SHOP. */
export function licenceEnvName(id: string): string {
  return 'PLUGIN_LICENCE_' + id.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

@Injectable()
export class PluginLicenceService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger('PluginLicences');
  private readonly verifiers = new Map<string, LicenceVerifier>();
  private readonly hooks = new Map<string, LicenceHooks>();
  private readonly listeners = new Map<string, Set<(s: LicenceStatus) => void>>();
  private rows = new Map<string, Row>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: PluginRegistry,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    await this.reload().catch((err) => this.logger.warn(`Licences not loaded: ${err?.message || err}`));
  }

  /** After every plugin has registered its verifier: start trials, refresh old checks. */
  async onApplicationBootstrap() {
    for (const p of this.registry.getAll()) {
      if (!this.spec(p.manifest.id) || !p.enabled) continue;
      this.applyKeyFromEnv(p.manifest.id);
      await this.startTrial(p.manifest.id).catch(() => undefined);
      const row = this.rows.get(p.manifest.id);
      const checked = row?.stored?.checkedAt ? Date.parse(row.stored.checkedAt) : 0;
      if (row?.key && Date.now() - checked > DAY) void this.check(p.manifest.id).catch(() => undefined);
    }
  }

  /** Once a day: check every stored key again. Safe on every instance (same answer, same write). */
  @Cron('17 3 * * *')
  async recheckAll() {
    for (const [id, row] of this.rows) {
      if (row.key && this.verifiers.has(id)) await this.check(id).catch(() => undefined);
    }
  }

  private async reload() {
    const rows = await this.prisma.installedPlugin.findMany({
      select: { id: true, licenceKey: true, licence: true, trialStartedAt: true },
    });
    this.rows = new Map(rows.map((r) => [r.id, {
      key: r.licenceKey ? open(r.licenceKey) || null : null,
      stored: (r.licence as unknown as StoredLicence) ?? null,
      trialStartedAt: r.trialStartedAt,
    }]));
  }

  /** The manifest's licence spec, when it asks for one. */
  spec(id: string): PluginLicenceSpec | null {
    const l = this.registry.get(id)?.manifest.licence;
    return l?.required ? l : null;
  }

  /** The plugin's licence status, or null when it needs none. */
  status(id: string): LicenceStatus | null {
    const spec = this.spec(id);
    if (!spec) return null;
    return licenceStatus(spec, this.rows.get(id) ?? { key: null, stored: null, trialStartedAt: null });
  }

  /** Called by a plugin (through ctx.licence.verifyWith) at startup. */
  register(id: string, verifier: LicenceVerifier, hooks: LicenceHooks = {}) {
    this.verifiers.set(id, verifier);
    this.hooks.set(id, hooks);
  }

  /** Tell the plugin a key is no longer used here (best effort, never throws). */
  private async release(id: string, key: string | null | undefined) {
    const onRelease = key ? this.hooks.get(id)?.onRelease : undefined;
    if (!onRelease || !key) return;
    try {
      await withTimeout(Promise.resolve().then(() => onRelease(key)), VERIFY_TIMEOUT_MS);
    } catch (err: any) {
      this.logger.warn(`Licence key for "${id}" not released at the seller: ${err?.message || err}`);
    }
  }

  onChange(id: string, fn: (s: LicenceStatus) => void): () => void {
    if (!this.listeners.has(id)) this.listeners.set(id, new Set());
    this.listeners.get(id)!.add(fn);
    return () => this.listeners.get(id)?.delete(fn);
  }

  private async save(id: string, data: { licenceKey?: string | null; licence?: StoredLicence | null; trialStartedAt?: Date }) {
    const write: any = { ...data };
    if ('licenceKey' in data) write.licenceKey = data.licenceKey ? seal(data.licenceKey) : null;
    if ('licence' in data) write.licence = data.licence ?? null;
    await this.prisma.installedPlugin.upsert({
      where: { id },
      create: { id, enabled: !!this.registry.get(id)?.enabled, config: {}, ...write },
      update: write,
    });
    const row = this.rows.get(id) ?? { key: null, stored: null, trialStartedAt: null };
    if ('licenceKey' in data) row.key = data.licenceKey ?? null;
    if ('licence' in data) row.stored = data.licence ?? null;
    if (data.trialStartedAt) row.trialStartedAt = data.trialStartedAt;
    this.rows.set(id, row);
    const status = this.status(id);
    if (status) {
      for (const fn of this.listeners.get(id) ?? []) {
        try { fn(status); } catch (err: any) { this.logger.warn(`Licence listener of "${id}" failed: ${err?.message}`); }
      }
    }
  }

  /**
   * A key given when the project was created (PLUGIN_LICENCE_<ID> in .env, the
   * id upper-cased with dashes as underscores) is entered once, on the first
   * start: only while no key is saved and no trial has begun. After that the
   * admin's Licence panel is the only place keys change, so removing a key
   * there sticks. The check runs in the background; startup never waits on it.
   */
  applyKeyFromEnv(id: string) {
    const raw = process.env[licenceEnvName(id)]?.trim();
    const row = this.rows.get(id);
    if (!raw || row?.key || row?.trialStartedAt) return;
    void this.setKey(id, raw, 'setup').then(
      (s) => this.logger.log(`Licence key for "${id}" from ${licenceEnvName(id)} entered (${s.state}).`),
      (err) => this.logger.warn(`Licence key for "${id}" from ${licenceEnvName(id)} not accepted: ${err?.message || err}`),
    );
  }

  /** Begin the trial the first time a licensed plugin runs without a key. */
  async startTrial(id: string) {
    if (!this.spec(id)) return;
    const row = this.rows.get(id);
    if (row?.trialStartedAt || row?.key) return;
    await this.save(id, { trialStartedAt: new Date() });
  }

  private async runVerifier(id: string, key: string): Promise<StoredLicence> {
    const verifier = this.verifiers.get(id);
    if (!verifier) throw new Error('the plugin is not running, so it can’t check keys');
    const answer = normalise(await withTimeout(Promise.resolve().then(() => verifier(key)), VERIFY_TIMEOUT_MS));
    return { ...answer, checkedAt: new Date().toISOString(), lastError: null };
  }

  private requireSpec(id: string) {
    if (!this.registry.get(id)) throw new NotFoundException(`Plugin "${id}" not found`);
    if (!this.spec(id)) throw new BadRequestException(`"${id}" doesn't use licence keys`);
  }

  /**
   * Enter a key. A key the seller rejects is refused and not stored; when the
   * check can't run (plugin off, seller unreachable) the key is kept unverified.
   */
  async setKey(id: string, rawKey: string, userEmail = 'admin'): Promise<LicenceStatus> {
    this.requireSpec(id);
    const key = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!key || key.length > 500 || /\s/.test(key)) throw new BadRequestException('Enter the licence key exactly as you received it');
    let stored: StoredLicence | null = null;
    try {
      stored = await this.runVerifier(id, key);
    } catch (err: any) {
      const reason = String(err?.message || err).slice(0, 300);
      this.logger.warn(`Licence key for "${id}" saved unverified: ${reason}`);
      await this.save(id, { licenceKey: key, licence: null });
      await this.audit.log({ email: userEmail }, 'updated', 'plugin', id, { licence: 'key added (not checked yet)' });
      return { ...this.status(id)!, lastError: reason };
    }
    if (!stored.valid) throw new BadRequestException(stored.message || 'The seller says this licence key is not valid');
    const previous = this.rows.get(id)?.key;
    await this.save(id, { licenceKey: key, licence: stored });
    if (previous && previous !== key) await this.release(id, previous);
    await this.audit.log({ email: userEmail }, 'updated', 'plugin', id, { licence: 'key added', tier: stored.tier });
    return this.status(id)!;
  }

  async removeKey(id: string, userEmail = 'admin'): Promise<LicenceStatus> {
    this.requireSpec(id);
    const previous = this.rows.get(id)?.key;
    await this.save(id, { licenceKey: null, licence: null });
    await this.release(id, previous);
    await this.audit.log({ email: userEmail }, 'updated', 'plugin', id, { licence: 'key removed' });
    return this.status(id)!;
  }

  /** Check the stored key again. An unreachable seller keeps the last answer. */
  async check(id: string): Promise<LicenceStatus> {
    this.requireSpec(id);
    const row = this.rows.get(id);
    if (!row?.key) return this.status(id)!;
    try {
      const stored = await this.runVerifier(id, row.key);
      await this.save(id, { licence: stored });
    } catch (err: any) {
      const lastError = String(err?.message || err).slice(0, 300);
      this.logger.warn(`Licence check for "${id}" failed: ${lastError}`);
      if (row.stored) await this.save(id, { licence: { ...row.stored, lastError } });
      return { ...this.status(id)!, lastError };
    }
    return this.status(id)!;
  }

  /** Whether a newer version of the plugin may be installed. */
  updatesAllowed(id: string): boolean {
    return this.status(id)?.updatesAllowed ?? true;
  }

  /** The key a plugin's own code may need (e.g. to download updates). */
  key(id: string): string | null {
    return this.rows.get(id)?.key ?? null;
  }
}
