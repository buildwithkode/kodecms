import { adminPageProblems, adminScriptPath } from './plugin-admin-pages';

describe('plugin admin pages', () => {
  const modules = [{ key: 'shop' }];

  it('accepts good pages', () => {
    expect(adminPageProblems(undefined)).toEqual([]);
    expect(adminPageProblems([
      { path: '', label: 'Shop', module: 'shop', script: 'admin/index.js' },
      { path: 'orders/settings', label: 'Order settings', script: 'admin/orders.mjs', hidden: true },
    ], modules)).toEqual([]);
  });

  it('reports bad paths, duplicates, unknown modules and unsafe scripts', () => {
    const problems = adminPageProblems([
      { path: 'Orders', label: 'x', script: 'a.js' },
      { path: '', label: 'a', script: 'a.js' },
      { path: '', label: 'b', script: 'b.js' },
      { path: 'x', label: '', script: 'a.js' },
      { path: 'y', label: 'y', module: 'nope', script: 'a.js' },
      { path: 'z', label: 'z', script: '../escape.js' },
      { path: 'w', label: 'w', script: '/etc/x.js' },
      { path: 'v', label: 'v', script: 'admin/page.ts' },
    ], modules);
    expect(problems).toEqual([
      expect.stringMatching(/adminPages\[0\]\.path/),
      'two admin pages use the path ""',
      'adminPages[3].label is required',
      expect.stringMatching(/module "nope"/),
      expect.stringMatching(/adminPages\[5\]\.script/),
      expect.stringMatching(/adminPages\[6\]\.script/),
      expect.stringMatching(/adminPages\[7\]\.script/),
    ]);
    expect(adminPageProblems('x')).toEqual(['"adminPages" must be a list']);
  });

  it('never resolves a script outside the plugin folder', () => {
    expect(adminScriptPath('/srv/plugins/a', 'admin/p.js')).toBe('/srv/plugins/a/admin/p.js');
    expect(adminScriptPath('/srv/plugins/a', '../b/p.js')).toBeNull();
    expect(adminScriptPath('/srv/plugins/a', '/etc/p.js')).toBeNull();
  });
});
