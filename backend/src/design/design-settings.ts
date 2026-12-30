import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppCacheService } from '../cache/app-cache.service';

/**
 * Site design: the website's look (logo, colours, fonts, corners, buttons, header
 * and footer), stored in `Setting.design` (row id 1). KodeCMS doesn't draw the
 * website, so these are design tokens a site reads — as JSON (`GET /api/design`)
 * or as CSS variables (`GET /api/design/tokens.css`) — and applies with no code.
 */

/** Fonts offered in the admin: Google Fonts names, or `system` (the visitor's own UI font, nothing to load). */
export const DESIGN_FONTS = [
  'system', 'Inter', 'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins', 'DM Sans', 'Nunito', 'Raleway',
  'Work Sans', 'Source Sans 3', 'Noto Sans', 'Outfit', 'Space Grotesk',
  'Playfair Display', 'Merriweather', 'Lora', 'EB Garamond', 'Libre Baskerville',
] as const;
export type DesignFont = (typeof DESIGN_FONTS)[number];
const SERIF_FONTS: readonly string[] = ['Playfair Display', 'Merriweather', 'Lora', 'EB Garamond', 'Libre Baskerville'];

export const DESIGN_RADII = { none: 0, small: 4, medium: 8, large: 16, full: 9999 } as const;
export type DesignRadius = keyof typeof DESIGN_RADII;
export const BUTTON_STYLES = ['solid', 'outline'] as const;
export const HEADER_LAYOUTS = ['left', 'center'] as const;
export const COLOR_KEYS = ['primary', 'accent', 'background', 'text', 'muted'] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

export interface DesignSettings {
  /** The website's logo (an uploaded media URL or a path from `/`); null = show the site name. */
  logoUrl: string | null;
  colors: Record<ColorKey, string>;
  font: { heading: DesignFont; body: DesignFont };
  radius: DesignRadius;
  button: { style: (typeof BUTTON_STYLES)[number] };
  header: { layout: (typeof HEADER_LAYOUTS)[number]; sticky: boolean };
  footer: { columns: 1 | 2 | 3 | 4 };
}

export const DEFAULT_DESIGN: DesignSettings = {
  logoUrl: null,
  colors: { primary: '#4f46e5', accent: '#f59e0b', background: '#ffffff', text: '#111827', muted: '#6b7280' },
  font: { heading: 'system', body: 'system' },
  radius: 'medium',
  button: { style: 'solid' },
  header: { layout: 'left', sticky: true },
  footer: { columns: 3 },
};

const HEX = /^#[0-9a-f]{6}$/;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function hex(v: unknown, what: string): string {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  const full = /^#[0-9a-f]{3}$/.test(s) ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}` : s;
  if (!HEX.test(full)) throw new BadRequestException(`${what} must be a colour like #1a2b3c`);
  return full;
}

function oneOf<T extends string>(v: unknown, list: readonly T[], what: string): T {
  if (typeof v !== 'string' || !(list as readonly string[]).includes(v)) throw new BadRequestException(`${what} must be one of: ${list.join(', ')}`);
  return v as T;
}

function logo(v: unknown): string | null {
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || v.length > 2000) throw new BadRequestException('Logo must be a link');
  const s = v.trim();
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return s;
  } catch { /* fall through */ }
  throw new BadRequestException('Logo must be an http(s) link or a path from /');
}

/** Checks settings from the admin (any subset of keys, nested objects partial too) and merges them into `current`. */
export function normalizeDesignSettings(input: unknown, current: DesignSettings = DEFAULT_DESIGN): DesignSettings {
  if (!isObject(input)) throw new BadRequestException('Site design settings must be an object');
  const out: DesignSettings = structuredClone(current);
  for (const key of Object.keys(input)) {
    const v = input[key];
    switch (key) {
      case 'logoUrl': out.logoUrl = logo(v); break;
      case 'colors': {
        if (!isObject(v)) throw new BadRequestException('Colours must be an object');
        for (const c of Object.keys(v)) out.colors[oneOf(c, COLOR_KEYS, 'Colour name')] = hex(v[c], `Colour "${c}"`);
        break;
      }
      case 'font': {
        if (!isObject(v)) throw new BadRequestException('Fonts must be an object');
        for (const f of Object.keys(v)) out.font[oneOf(f, ['heading', 'body'] as const, 'Font slot')] = oneOf(v[f], DESIGN_FONTS, `Font "${f}"`);
        break;
      }
      case 'radius': out.radius = oneOf(v, Object.keys(DESIGN_RADII) as DesignRadius[], 'Corners'); break;
      case 'button': {
        if (!isObject(v)) throw new BadRequestException('Button must be an object');
        if ('style' in v) out.button.style = oneOf(v.style, BUTTON_STYLES, 'Button style');
        break;
      }
      case 'header': {
        if (!isObject(v)) throw new BadRequestException('Header must be an object');
        if ('layout' in v) out.header.layout = oneOf(v.layout, HEADER_LAYOUTS, 'Header layout');
        if ('sticky' in v) {
          if (typeof v.sticky !== 'boolean') throw new BadRequestException('Header "sticky" must be true or false');
          out.header.sticky = v.sticky;
        }
        break;
      }
      case 'footer': {
        if (!isObject(v)) throw new BadRequestException('Footer must be an object');
        if ('columns' in v) {
          const n = Number(v.columns);
          if (![1, 2, 3, 4].includes(n)) throw new BadRequestException('Footer columns must be 1 to 4');
          out.footer.columns = n as 1 | 2 | 3 | 4;
        }
        break;
      }
      default:
        throw new BadRequestException(`Unknown site design setting "${key}"`);
    }
  }
  return out;
}

/** What's stored, tolerantly: a bad or missing value falls back to the default. */
export function readDesignSettings(raw: unknown): DesignSettings {
  if (!isObject(raw)) return structuredClone(DEFAULT_DESIGN);
  let out = structuredClone(DEFAULT_DESIGN);
  const parts: Array<[string, unknown]> = [];
  for (const key of Object.keys(DEFAULT_DESIGN)) {
    const v = raw[key];
    if (v === undefined) continue;
    // Nested objects key by key, so one bad colour doesn't reset the others.
    if (isObject(v)) for (const k of Object.keys(v)) parts.push([key, { [k]: v[k] }]);
    else parts.push([key, v]);
  }
  for (const [key, v] of parts) {
    try { out = normalizeDesignSettings({ [key]: v }, out); } catch { /* keep the default */ }
  }
  return out;
}

function fontStack(font: DesignFont): string {
  if (font === 'system') return 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  return `"${font}", ${SERIF_FONTS.includes(font) ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
}

/** The Google Fonts stylesheet for the chosen fonts, or null when both are `system`. */
export function googleFontsUrl(s: DesignSettings): string | null {
  const fonts = [...new Set([s.font.heading, s.font.body])].filter((f) => f !== 'system');
  if (!fonts.length) return null;
  const families = fonts.map((f) => `family=${f.replace(/ /g, '+')}:wght@400;500;600;700`).join('&');
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

/** The tokens as CSS custom properties on :root. */
export function designCss(s: DesignSettings): string {
  const vars: Array<[string, string]> = [
    ...COLOR_KEYS.map((c): [string, string] => [`--np-color-${c}`, s.colors[c]]),
    ['--np-font-heading', fontStack(s.font.heading)],
    ['--np-font-body', fontStack(s.font.body)],
    ['--np-radius', `${DESIGN_RADII[s.radius]}px`],
    ['--np-footer-columns', String(s.footer.columns)],
  ];
  return `:root {\n${vars.map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`;
}

/** What a website gets from GET /api/design. */
export interface PublicDesign extends DesignSettings {
  radiusPx: number;
  fontStacks: { heading: string; body: string };
  googleFontsUrl: string | null;
  css: string;
}

export function publicDesign(s: DesignSettings): PublicDesign {
  return {
    ...s,
    radiusPx: DESIGN_RADII[s.radius],
    fontStacks: { heading: fontStack(s.font.heading), body: fontStack(s.font.body) },
    googleFontsUrl: googleFontsUrl(s),
    css: designCss(s),
  };
}

const CACHE_KEY = 'design:public';
const CACHE_TTL = 60_000;

@Injectable()
export class DesignSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: AppCacheService,
  ) {}

  async get(): Promise<DesignSettings> {
    const row = await this.prisma.setting.findUnique({ where: { id: 1 }, select: { design: true } });
    return readDesignSettings(row?.design);
  }

  /** Cached for 60 s; every write clears it. */
  async publicConfig(): Promise<PublicDesign> {
    const cached = await this.cache.get<PublicDesign>(CACHE_KEY);
    if (cached) return cached;
    const config = publicDesign(await this.get());
    await this.cache.set(CACHE_KEY, config, CACHE_TTL);
    return config;
  }

  private async save(next: DesignSettings): Promise<DesignSettings> {
    await this.prisma.setting.upsert({ where: { id: 1 }, update: { design: next as any }, create: { id: 1, design: next as any } });
    await this.cache.del(CACHE_KEY);
    return next;
  }

  /** Admin: merge a change in. */
  async update(input: unknown): Promise<DesignSettings> {
    return this.save(normalizeDesignSettings(input, await this.get()));
  }

  /** Site import / "Reset to defaults": replace everything. */
  async replace(input: unknown): Promise<DesignSettings> {
    return this.save(normalizeDesignSettings(input, DEFAULT_DESIGN));
  }
}
