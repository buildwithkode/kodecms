import { hasPlainSecrets, openPluginConfig, sealPluginConfig, secretKeys } from './plugin-secrets';

const manifest = {
  configSchema: [
    { name: 'apiKey', label: 'API key', type: 'password' as const },
    { name: 'webhookSecret', label: 'Webhook secret', type: 'password' as const },
    { name: 'mode', label: 'Mode', type: 'select' as const },
  ],
};

describe('plugin secrets', () => {
  it('finds the password-type settings', () => {
    expect([...secretKeys(manifest)]).toEqual(['apiKey', 'webhookSecret']);
    expect(secretKeys({}).size).toBe(0);
  });

  it('seals secrets for storage and leaves everything else as is', () => {
    const stored = sealPluginConfig(manifest, { apiKey: 'sk_live_123', webhookSecret: '', mode: 'test', extra: 5 });
    expect(stored.apiKey).toMatch(/^enc:v1:/);
    expect(stored.apiKey).not.toContain('sk_live_123');
    expect(stored.webhookSecret).toBe(''); // empty = not set, nothing to hide
    expect(stored.mode).toBe('test');
    expect(stored.extra).toBe(5);
  });

  it('opens what it sealed, so plugins see plain values', () => {
    const stored = sealPluginConfig(manifest, { apiKey: 'sk_live_123', mode: 'live' });
    expect(openPluginConfig(manifest, stored)).toEqual({ apiKey: 'sk_live_123', mode: 'live' });
  });

  it('never seals twice', () => {
    const once = sealPluginConfig(manifest, { apiKey: 'abc' });
    const twice = sealPluginConfig(manifest, once);
    expect(twice.apiKey).toBe(once.apiKey);
    expect(openPluginConfig(manifest, twice).apiKey).toBe('abc');
  });

  it('reads a value that can no longer be opened as not set', () => {
    expect(openPluginConfig(manifest, { apiKey: 'enc:v1:not-really-sealed' }).apiKey).toBe('');
  });

  it('spots secrets stored in plain text before sealing existed', () => {
    expect(hasPlainSecrets(manifest, { apiKey: 'plain' })).toBe(true);
    expect(hasPlainSecrets(manifest, sealPluginConfig(manifest, { apiKey: 'plain' }))).toBe(false);
    expect(hasPlainSecrets(manifest, { apiKey: '', mode: 'x' })).toBe(false);
  });
});
