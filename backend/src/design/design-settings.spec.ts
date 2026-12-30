import { BadRequestException } from '@nestjs/common';
import { DEFAULT_DESIGN, designCss, googleFontsUrl, normalizeDesignSettings, publicDesign, readDesignSettings } from './design-settings';

describe('site design settings', () => {
  it('merges a partial change, keeping everything else', () => {
    const next = normalizeDesignSettings({ colors: { primary: '#ABC' }, header: { sticky: false } });
    expect(next.colors).toEqual({ ...DEFAULT_DESIGN.colors, primary: '#aabbcc' });
    expect(next.header).toEqual({ layout: 'left', sticky: false });
    expect(next.font).toEqual(DEFAULT_DESIGN.font);
    expect(DEFAULT_DESIGN.colors.primary).toBe('#4f46e5'); // the default itself is untouched
  });

  it('refuses bad values with a plain reason', () => {
    const bad = (v: unknown) => () => normalizeDesignSettings(v);
    expect(bad({ colors: { primary: 'red' } })).toThrow(/colour like #1a2b3c/);
    expect(bad({ colors: { shadow: '#000000' } })).toThrow(BadRequestException);
    expect(bad({ font: { body: 'Comic Sans MS' } })).toThrow(/Font "body"/);
    expect(bad({ radius: 'huge' })).toThrow(/Corners/);
    expect(bad({ footer: { columns: 6 } })).toThrow(/1 to 4/);
    expect(bad({ logoUrl: 'javascript:alert(1)' })).toThrow(/Logo/);
    expect(bad({ logoUrl: '//evil.example/x.png' })).toThrow(/Logo/);
    expect(bad({ wallpaper: 'x' })).toThrow(/Unknown/);
  });

  it('accepts logo links and paths, and clears the logo', () => {
    expect(normalizeDesignSettings({ logoUrl: 'https://cdn.example.com/logo.svg' }).logoUrl).toBe('https://cdn.example.com/logo.svg');
    expect(normalizeDesignSettings({ logoUrl: '/uploads/logo.png' }).logoUrl).toBe('/uploads/logo.png');
    expect(normalizeDesignSettings({ logoUrl: '' }).logoUrl).toBeNull();
  });

  it('reads stored settings tolerantly, one value at a time', () => {
    const s = readDesignSettings({ colors: { primary: '#123456', text: 'nope' }, radius: 'full', junk: 1 });
    expect(s.colors.primary).toBe('#123456');
    expect(s.colors.text).toBe(DEFAULT_DESIGN.colors.text);
    expect(s.radius).toBe('full');
    expect(readDesignSettings(null)).toEqual(DEFAULT_DESIGN);
  });

  it('builds CSS variables and the Google Fonts link', () => {
    const s = normalizeDesignSettings({ font: { heading: 'Playfair Display', body: 'Inter' }, radius: 'large' });
    const css = designCss(s);
    expect(css).toContain('--np-color-primary: #4f46e5;');
    expect(css).toContain('--np-font-heading: "Playfair Display", Georgia, serif;');
    expect(css).toContain('--np-radius: 16px;');
    expect(googleFontsUrl(s)).toBe('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap');
    expect(googleFontsUrl(DEFAULT_DESIGN)).toBeNull();
    expect(publicDesign(s)).toMatchObject({ radiusPx: 16, fontStacks: { body: '"Inter", system-ui, sans-serif' } });
  });
});
