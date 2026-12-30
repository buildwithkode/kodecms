import { config } from './cms';

/** Site design from the admin (Settings → Site design), as GET /api/design returns it. */
export interface SiteDesign {
  logoUrl: string | null;
  colors: { primary: string; accent: string; background: string; text: string; muted: string };
  radiusPx: number;
  fontStacks: { heading: string; body: string };
  googleFontsUrl: string | null;
  button?: { style: 'solid' | 'outline' };
  header: { layout: 'left' | 'center'; sticky: boolean };
  footer: { columns: number };
}

/** Cached for a minute like the content. Null when the CMS has no design settings (older KodeCMS) — the CSS defaults apply. */
export async function getDesign(): Promise<SiteDesign | null> {
  try {
    const res = await fetch(`${config.url.replace(/\/+$/, '')}/api/design`, { next: { revalidate: 60 } });
    return res.ok ? ((await res.json()) as SiteDesign) : null;
  } catch {
    return null;
  }
}

/** The design as the starter's CSS variables (see app/globals.css). */
export function designStyle(d: SiteDesign): string {
  const c = d.colors;
  return `:root{--fg:${c.text};--muted:${c.muted};--bg:${c.background};--accent:${c.primary};--accent-2:${c.accent};`
    + `--border:color-mix(in srgb, ${c.muted} 30%, transparent);--radius:${Math.min(d.radiusPx, 24)}px;`
    + `--font-body:${d.fontStacks.body};--font-heading:${d.fontStacks.heading};--button-radius:${d.radiusPx}px;color-scheme:light}`
    + (d.button?.style === 'outline' ? '.button{background:transparent;color:var(--accent)}' : '');
}
