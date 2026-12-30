import { corsOptionsDelegate } from './cors-origin';

describe('corsOptionsDelegate', () => {
  const optionsFor = (url: string, open: string[] = ['shop']) =>
    new Promise<any>((resolve) => corsOptionsDelegate(() => open)({ url }, (_err, options) => resolve(options)));

  it('opens a browserApi path to every website, without cookies or login headers', async () => {
    const o = await optionsFor('/api/shop/carts/abc/items?x=1');
    expect(o).toMatchObject({ origin: '*', credentials: false, allowedHeaders: ['Content-Type'] });
    expect((await optionsFor('/api/SHOP/products')).origin).toBe('*');
  });

  it('keeps every other path on the admin rules', async () => {
    for (const url of ['/api/commerce/orders', '/api/shopping', '/api/auth/login', '/shop/carts', '/api', '/api/%E0%A4%A']) {
      const o = await optionsFor(url);
      expect(o.credentials).toBe(true);
      expect(typeof o.origin).toBe('function');
    }
  });

  it('follows the open list on every request (a plugin switched off closes it)', async () => {
    expect((await optionsFor('/api/shop/carts', [])).credentials).toBe(true);
  });
});
