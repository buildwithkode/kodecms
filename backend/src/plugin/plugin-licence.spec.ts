import { licenceEnvName, licenceStatus } from './plugin-licence';

describe('licenceStatus', () => {
  const now = Date.parse('2027-01-20T12:00:00Z');
  const DAY = 86_400_000;
  const spec = { required: true };
  const none = { key: null, stored: null, trialStartedAt: null };
  const ok = (extra: any = {}) => ({ valid: true, expiresAt: null, tier: 'pro', message: null, checkedAt: '2027-01-20T00:00:00Z', ...extra });

  it('runs a 14-day trial from the first start, then expires — without blocking anything but updates', () => {
    expect(licenceStatus(spec, none, now)).toMatchObject({ state: 'trial', daysLeft: 14, updatesAllowed: true });
    expect(licenceStatus(spec, { ...none, trialStartedAt: new Date(now - 10 * DAY) }, now)).toMatchObject({ state: 'trial', daysLeft: 4 });
    expect(licenceStatus(spec, { ...none, trialStartedAt: new Date(now - 14 * DAY) }, now)).toMatchObject({ state: 'expired', daysLeft: 0, updatesAllowed: false });
    expect(licenceStatus({ required: true, trialDays: 30 }, { ...none, trialStartedAt: new Date(now - 20 * DAY) }, now).state).toBe('trial');
    expect(licenceStatus({ required: true, trialDays: 0 }, none, now).state).toBe('expired');
  });

  it('reads a checked key', () => {
    const key = (stored: any) => licenceStatus(spec, { key: 'ABCD-1234', stored, trialStartedAt: null }, now);
    expect(key(null)).toMatchObject({ state: 'unverified', updatesAllowed: true, keyHint: '1234' });
    expect(key(ok())).toMatchObject({ state: 'valid', tier: 'pro', updatesAllowed: true });
    expect(key(ok({ expiresAt: new Date(now + 30 * DAY).toISOString() })).state).toBe('valid');
    expect(key(ok({ expiresAt: new Date(now + 5 * DAY).toISOString() }))).toMatchObject({ state: 'expiring', daysLeft: 5, updatesAllowed: true });
    expect(key(ok({ expiresAt: new Date(now - DAY).toISOString() }))).toMatchObject({ state: 'expired', updatesAllowed: false });
    expect(key(ok({ valid: false, message: 'Refunded' }))).toMatchObject({ state: 'invalid', message: 'Refunded', updatesAllowed: false });
  });

  it('a key wins over the trial', () => {
    const s = licenceStatus(spec, { key: 'K', stored: ok(), trialStartedAt: new Date(now - 100 * DAY) }, now);
    expect(s.state).toBe('valid');
    expect(s.trialEndsAt).toBeNull();
  });
});

describe('licenceEnvName', () => {
  it('turns a plugin id into its .env name', () => {
    expect(licenceEnvName('my-shop')).toBe('PLUGIN_LICENCE_MY_SHOP');
    expect(licenceEnvName('my.plugin-2')).toBe('PLUGIN_LICENCE_MY_PLUGIN_2');
  });
});
