import { generateKeyPairSync, KeyObject } from 'crypto';
import { writeZip } from '../src/plugin/plugin-archive';
import { MANIFEST_FILE, SIGNATURE_FILE, signFiles } from '../src/plugin/plugin-package';

/** An Ed25519 publisher key: `pub` is what goes in PLUGIN_TRUSTED_KEYS. */
export function makeKey(): { privateKey: KeyObject; pub: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey, pub: (publicKey.export({ format: 'jwk' }) as { x: string }).x };
}

export interface FixtureOptions {
  id?: string;
  version?: string;
  permissions?: string[];
  nodepress?: string;
  signWith?: KeyObject;
  /** Throw from onModuleInit (breaks startup). */
  crash?: boolean;
  /** Overrides for the manifest the code exports (to test a mismatch). */
  codeManifest?: Record<string, any>;
  /** Wrap everything in a top folder, as "Compress folder" does. */
  topFolder?: string;
  extraFiles?: Record<string, string>;
  /**
   * Add GET/POST /api/plug-<id>/notes backed by ctx.db (the plugin's own
   * `notes` table — pass the migration that creates it in codeManifest.migrations).
   */
  notes?: boolean;
  /** Manifest `configSchema` (settings shown on the Plugins page). */
  configSchema?: Record<string, any>[];
  /** Manifest `licence` (e.g. { required: true }). */
  licence?: Record<string, any>;
  /**
   * Register a licence verifier driven by globalThis.__licenceMode:
   * 'down' throws (seller unreachable); otherwise key "GOOD" is valid (pro, for
   * globalThis.__licenceDays days or forever), "EXPIRING" ends in 5 days, others are rejected.
   * Adds GET /api/plug-<id>/licence returning ctx.licence.status().
   */
  verifier?: boolean;
}

/**
 * A real uploadable plugin, in plain JavaScript (decorators applied by hand):
 * a service that stamps `_hello` on new entries and a controller at
 * GET /api/plug-<id>, declared in a sub-module so route gating must follow it.
 */
export function pluginEntry(id: string, opts: FixtureOptions = {}) {
  return `'use strict';
const { Module, Injectable, Inject, Controller, Get, Post, Body } = require('@nestjs/common');
const { PluginContextModule, PLUGIN_CONTEXT, PluginEvents } = require('@nodepress/plugin-sdk');
const json = require('../${MANIFEST_FILE}');
const manifest = Object.assign({}, json, ${JSON.stringify(opts.codeManifest ?? {})});

class HelloService {
  constructor(ctx) { this.ctx = ctx; }
  onModuleInit() {
    ${opts.crash ? `throw new Error('boom from ${id}');` : ''}
    ${opts.verifier ? `this.ctx.licence.verifyWith(async (key) => {
      if (globalThis.__licenceMode === 'down') throw new Error('licence server unreachable');
      const day = 86400000;
      if (key === 'GOOD') return { valid: true, tier: 'pro', expiresAt: globalThis.__licenceDays ? new Date(Date.now() + globalThis.__licenceDays * day).toISOString() : null, message: 'Licensed to tests' };
      if (key === 'EXPIRING') return { valid: true, tier: 'starter', expiresAt: new Date(Date.now() + 5 * day).toISOString() };
      return { valid: false, message: 'Unknown key' };
    }, { onRelease: (key) => { (globalThis.__licenceReleased ||= []).push(key); } });` : ''}
    this.ctx.on(PluginEvents.ENTRY_BEFORE_CREATE, (p) => {
      if (p && p.data) p.data._hello = this.ctx.config().greeting;
    });
  }
}
Injectable()(HelloService);
Inject(PLUGIN_CONTEXT)(HelloService, undefined, 0);

class HelloController {
  constructor(ctx) { this.ctx = ctx; }
  hi() { return { hello: '${id}' }; }
  licence() { return this.ctx.licence.status(); }
}
Inject(PLUGIN_CONTEXT)(HelloController, undefined, 0);
Get()(HelloController.prototype, 'hi', Object.getOwnPropertyDescriptor(HelloController.prototype, 'hi'));
Get('licence')(HelloController.prototype, 'licence', Object.getOwnPropertyDescriptor(HelloController.prototype, 'licence'));
Controller('plug-${id}')(HelloController);

${opts.notes ? `
class NotesController {
  constructor(ctx) { this.ctx = ctx; }
  list() { return this.ctx.db.query('SELECT id, body FROM notes ORDER BY id'); }
  add(body) {
    return this.ctx.db.transaction(async (tx) => {
      const rows = await tx.query('INSERT INTO notes (body) VALUES ($1) RETURNING id, body', body.body);
      return rows[0];
    });
  }
}
Inject(PLUGIN_CONTEXT)(NotesController, undefined, 0);
Get()(NotesController.prototype, 'list', Object.getOwnPropertyDescriptor(NotesController.prototype, 'list'));
Post()(NotesController.prototype, 'add', Object.getOwnPropertyDescriptor(NotesController.prototype, 'add'));
Body()(NotesController.prototype, 'add', 0);
Controller('plug-${id}/notes')(NotesController);
` : 'class NotesController {}'}
class HelloRoutesModule {}
Module({ imports: [PluginContextModule.forPlugin(manifest)], controllers: [HelloController${opts.notes ? ', NotesController' : ''}] })(HelloRoutesModule);

class HelloModule {}
Module({ imports: [PluginContextModule.forPlugin(manifest), HelloRoutesModule], providers: [HelloService] })(HelloModule);

module.exports = { manifest, module: HelloModule };
`;
}

export function pluginFiles(opts: FixtureOptions = {}): Map<string, Buffer> {
  const id = opts.id ?? 'hello';
  const manifest = {
    id,
    name: `Hello ${id}`,
    version: opts.version ?? '1.0.0',
    description: 'Test plugin',
    author: 'Tests',
    permissions: opts.permissions ?? ['entries:read', 'entries:write'],
    nodepress: opts.nodepress ?? '>=1.0.0',
    main: 'dist/index.js',
    defaultConfig: { greeting: 'hello' },
    ...(opts.licence ? { licence: opts.licence } : {}),
    ...(opts.configSchema ? { configSchema: opts.configSchema } : {}),
  };
  const files = new Map<string, Buffer>([
    [MANIFEST_FILE, Buffer.from(JSON.stringify(manifest, null, 2))],
    ['dist/index.js', Buffer.from(pluginEntry(id, opts))],
    ...Object.entries(opts.extraFiles ?? {}).map(([k, v]) => [k, Buffer.from(v)] as [string, Buffer]),
  ]);
  if (opts.signWith) files.set(SIGNATURE_FILE, signFiles(files, opts.signWith));
  return files;
}

export function pluginZip(opts: FixtureOptions = {}): Buffer {
  const files = pluginFiles(opts);
  if (!opts.topFolder) return writeZip(files);
  return writeZip(new Map([...files].map(([k, v]) => [`${opts.topFolder}/${k}`, v])));
}
