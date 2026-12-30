'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'use-intl';
import { Check, Copy, Loader2, AlertTriangle, RotateCcw } from 'lucide-react';
import { ReadOnly } from '@/components/ReadOnly';
import { MediaPickerModal } from '@/components/MediaPickerModal';
import api from '@/lib/axios';
import { apiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import { useAccess } from '@/lib/use-access';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

// Mirrors backend/src/design/design-settings.ts.
const FONTS = [
  'system', 'Inter', 'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins', 'DM Sans', 'Nunito', 'Raleway',
  'Work Sans', 'Source Sans 3', 'Noto Sans', 'Outfit', 'Space Grotesk',
  'Playfair Display', 'Merriweather', 'Lora', 'EB Garamond', 'Libre Baskerville',
] as const;
const SERIF = ['Playfair Display', 'Merriweather', 'Lora', 'EB Garamond', 'Libre Baskerville'];
const RADII = { none: 0, small: 4, medium: 8, large: 16, full: 9999 } as const;
const COLOR_KEYS = ['primary', 'accent', 'background', 'text', 'muted'] as const;
type ColorKey = (typeof COLOR_KEYS)[number];
type Font = (typeof FONTS)[number];
type Radius = keyof typeof RADII;

interface Design {
  logoUrl: string | null;
  colors: Record<ColorKey, string>;
  font: { heading: Font; body: Font };
  radius: Radius;
  button: { style: 'solid' | 'outline' };
  header: { layout: 'left' | 'center'; sticky: boolean };
  footer: { columns: 1 | 2 | 3 | 4 };
}
type Loaded = Design & { links?: { json: string; css: string } };

const HEX = /^#[0-9a-f]{6}$/i;

function fontStack(f: Font) {
  if (f === 'system') return 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  return `"${f}", ${SERIF.includes(f) ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
}

/** WCAG relative luminance and contrast ratio. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  if (!HEX.test(a) || !HEX.test(b)) return 21;
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** White or near-black, whichever reads better on `bg`. */
const onColor = (bg: string) => (contrast(bg, '#ffffff') >= contrast(bg, '#111827') ? '#ffffff' : '#111827');

/** Loads the chosen Google Fonts into the admin page, for the preview only. */
function usePreviewFonts(fonts: Font[]) {
  const key = [...new Set(fonts)].filter((f) => f !== 'system').sort().join('|');
  useEffect(() => {
    if (!key) return;
    const id = 'np-design-preview-fonts';
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    link.href = `https://fonts.googleapis.com/css2?${key.split('|').map((f) => `family=${f.replace(/ /g, '+')}:wght@400;600;700`).join('&')}&display=swap`;
  }, [key]);
}

function Choice<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg border p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-3 py-1.5 text-sm transition-colors',
            value === o.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** One setting: name and a plain explanation on the left, the control on the right. */
function Row({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 py-3 sm:grid-cols-[minmax(0,14rem)_1fr] sm:items-center sm:gap-6 border-b last:border-b-0">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {help && <p className="text-xs text-muted-foreground">{help}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function ColorRow({ name, help, value, onChange, invalid }: {
  name: string; help: string; value: string; onChange: (v: string) => void; invalid: string;
}) {
  const ok = HEX.test(value);
  return (
    <Row label={name} help={help}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={name}
          value={ok ? value : '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded border bg-transparent p-0.5"
        />
        <Input
          aria-label={name}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          className={cn('w-32 font-mono', !ok && 'border-destructive')}
          maxLength={7}
        />
        {!ok && <span className="text-xs text-destructive">{invalid}</span>}
      </div>
    </Row>
  );
}

function CopyLine({ text }: { text: string }) {
  const t = useTranslations('design');
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1.5 text-xs">{text}</code>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? t('use.copied') : t('use.copy')}
      </Button>
    </div>
  );
}

function Preview({ d }: { d: Design }) {
  const t = useTranslations('design');
  const c = d.colors;
  const r = RADII[d.radius];
  const ok = COLOR_KEYS.every((k) => HEX.test(c[k]));
  if (!ok) return null;
  const btnText = onColor(c.primary);
  const primaryBtn: React.CSSProperties = d.button.style === 'solid'
    ? { background: c.primary, color: btnText, border: `2px solid ${c.primary}` }
    : { background: 'transparent', color: c.primary, border: `2px solid ${c.primary}` };
  const secondBtn: React.CSSProperties = { background: 'transparent', color: c.text, border: `2px solid ${c.muted}` };
  const btn: React.CSSProperties = { borderRadius: r, padding: '8px 16px', fontWeight: 600, fontSize: 14, fontFamily: fontStack(d.font.body) };
  const menu = [t('preview.menuHome'), t('preview.menuAbout'), t('preview.menuBlog'), t('preview.menuContact')];
  const logo = d.logoUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={d.logoUrl} alt="" style={{ height: 28, maxWidth: 140, objectFit: 'contain' }} />
    : <span style={{ fontFamily: fontStack(d.font.heading), fontWeight: 700, fontSize: 18 }}>{t('preview.siteName')}</span>;

  return (
    <div
      aria-label={t('preview.title')}
      className="overflow-hidden rounded-lg border shadow-sm"
      style={{ background: c.background, color: c.text, fontFamily: fontStack(d.font.body) }}
    >
      <div style={{ borderBottom: `1px solid ${c.muted}33`, padding: '12px 20px', position: 'relative' }}>
        {d.header.layout === 'left' ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            {logo}
            <nav style={{ display: 'flex', gap: 14, fontSize: 13 }}>{menu.map((m) => <span key={m}>{m}</span>)}</nav>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            {logo}
            <nav style={{ display: 'flex', gap: 14, fontSize: 13 }}>{menu.map((m) => <span key={m}>{m}</span>)}</nav>
          </div>
        )}
      </div>
      <div style={{ padding: '28px 20px' }}>
        <h2 style={{ fontFamily: fontStack(d.font.heading), fontSize: 26, fontWeight: 700, lineHeight: 1.2, margin: 0 }}>{t('preview.heading')}</h2>
        <p style={{ marginTop: 10, fontSize: 15, lineHeight: 1.6 }}>
          {t('preview.text')}{' '}
          <span style={{ color: c.primary, textDecoration: 'underline' }}>{t('preview.link')}</span>
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          <span style={{ ...btn, ...primaryBtn }}>{t('preview.primaryButton')}</span>
          <span style={{ ...btn, ...secondBtn }}>{t('preview.secondaryButton')}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 24 }}>
          {[0, 1].map((i) => (
            <div key={i} style={{ border: `1px solid ${c.muted}33`, borderRadius: Math.min(r, 24), overflow: 'hidden' }}>
              <div style={{ height: 64, background: `${c.primary}${i ? '22' : '44'}` }} />
              <div style={{ padding: 12 }}>
                <span style={{ background: c.accent, color: onColor(c.accent), fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: Math.min(r, 999) }}>{t('preview.cardTag')}</span>
                <p style={{ fontFamily: fontStack(d.font.heading), fontWeight: 600, margin: '8px 0 2px' }}>{t('preview.cardTitle')}</p>
                <p style={{ color: c.muted, fontSize: 12, margin: 0 }}>{t('preview.cardText')}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ borderTop: `1px solid ${c.muted}33`, padding: '16px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${d.footer.columns}, minmax(0, 1fr))`, gap: 12 }}>
          {Array.from({ length: d.footer.columns }, (_, i) => (
            <div key={i} style={{ fontSize: 12 }}>
              <p style={{ fontWeight: 600, margin: '0 0 4px' }}>{t('preview.footerHeading')}</p>
              <p style={{ color: c.muted, margin: 0 }}>{t('preview.footerLink')}</p>
            </div>
          ))}
        </div>
        <p style={{ color: c.muted, fontSize: 11, marginTop: 12 }}>{t('preview.copyright')}</p>
      </div>
    </div>
  );
}

export default function SiteDesignPage() {
  const t = useTranslations('design');
  const { canEdit } = useAccess();
  const [saved, setSaved] = useState<Design | null>(null);
  const [d, setD] = useState<Design | null>(null);
  const [links, setLinks] = useState<Loaded['links']>();
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const { data } = await api.get<Loaded>('/design/settings');
      const { links: l, ...rest } = data;
      setSaved(rest);
      setD(structuredClone(rest));
      setLinks(l);
    } catch (err) {
      toast.error(apiErrorMessage(err, t('loadFailed')));
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  usePreviewFonts(d ? [d.font.heading, d.font.body] : []);

  const dirty = useMemo(() => !!d && !!saved && JSON.stringify(d) !== JSON.stringify(saved), [d, saved]);
  const valid = !!d && COLOR_KEYS.every((k) => HEX.test(d.colors[k]));
  const lowContrast = !!d && valid && contrast(d.colors.text, d.colors.background) < 4.5;

  const set = <K extends keyof Design>(key: K, value: Design[K]) => setD((cur) => (cur ? { ...cur, [key]: value } : cur));
  const setColor = (k: ColorKey, v: string) => setD((cur) => (cur ? { ...cur, colors: { ...cur.colors, [k]: v.toLowerCase() } } : cur));

  const save = async () => {
    if (!d) return;
    setSaving(true);
    try {
      const { data } = await api.put<Design>('/design/settings', d);
      setSaved(data);
      setD(structuredClone(data));
      toast.success(t('saved'));
    } catch (err) {
      toast.error(apiErrorMessage(err, t('saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    try {
      const { data } = await api.post<Design>('/design/reset');
      setSaved(data);
      setD(structuredClone(data));
      toast.success(t('resetDone'));
    } catch (err) {
      toast.error(apiErrorMessage(err, t('saveFailed')));
    }
  };

  if (!d) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  const fontLabel = (f: Font) => (f === 'system' ? t('fonts.system') : f);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
        {canEdit('design') && (
          <div className="flex items-center gap-2">
            {dirty && <span className="text-xs text-amber-600 dark:text-amber-400">{t('unsaved')}</span>}
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="outline" type="button" />}>
                <RotateCcw className="h-4 w-4" />{t('reset')}
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t('resetTitle')}</AlertDialogTitle>
                  <AlertDialogDescription>{t('resetBody')}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
                  <AlertDialogAction onClick={reset}>{t('resetConfirm')}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button type="button" onClick={save} disabled={!dirty || !valid || saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}{t('save')}
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]">
        <ReadOnly module="design">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>{t('logo.title')}</CardTitle>
                <CardDescription>{t('logo.help')}</CardDescription>
              </CardHeader>
              <CardContent>
                <MediaPickerModal
                  value={d.logoUrl ? { url: d.logoUrl, alt: '' } : null}
                  onChange={(val) => set('logoUrl', val?.url || null)}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('colors.title')}</CardTitle>
                <CardDescription>{t('colors.help')}</CardDescription>
              </CardHeader>
              <CardContent>
                {COLOR_KEYS.map((k) => (
                  <ColorRow
                    key={k}
                    name={t(`colors.${k}`)}
                    help={t(`colors.${k}Help`)}
                    value={d.colors[k]}
                    onChange={(v) => setColor(k, v)}
                    invalid={t('colors.invalid')}
                  />
                ))}
                {lowContrast && (
                  <p className="mt-3 flex gap-2 text-sm text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />{t('colors.lowContrast')}
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('fonts.title')}</CardTitle>
                <CardDescription>{t('fonts.help')}</CardDescription>
              </CardHeader>
              <CardContent>
                {(['heading', 'body'] as const).map((slot) => (
                  <Row key={slot} label={t(`fonts.${slot}`)}>
                    <Select value={d.font[slot]} onValueChange={(v) => set('font', { ...d.font, [slot]: v as Font })}>
                      <SelectTrigger className="w-64" aria-label={t(`fonts.${slot}`)}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {FONTS.map((f) => <SelectItem key={f} value={f}>{fontLabel(f)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Row>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>{t('shape.title')}</CardTitle></CardHeader>
              <CardContent>
                <Row label={t('shape.radius')} help={t('shape.radiusHelp')}>
                  <Choice
                    label={t('shape.radius')}
                    value={d.radius}
                    onChange={(v) => set('radius', v)}
                    options={(Object.keys(RADII) as Radius[]).map((v) => ({ value: v, label: t(`shape.${v}`) }))}
                  />
                </Row>
                <Row label={t('shape.button')} help={t('shape.buttonHelp')}>
                  <Choice
                    label={t('shape.button')}
                    value={d.button.style}
                    onChange={(v) => set('button', { style: v })}
                    options={[{ value: 'solid', label: t('shape.solid') }, { value: 'outline', label: t('shape.outline') }]}
                  />
                </Row>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>{t('layout.title')}</CardTitle></CardHeader>
              <CardContent>
                <Row label={t('layout.header')} help={t('layout.headerHelp')}>
                  <Choice
                    label={t('layout.header')}
                    value={d.header.layout}
                    onChange={(v) => set('header', { ...d.header, layout: v })}
                    options={[{ value: 'left', label: t('layout.left') }, { value: 'center', label: t('layout.center') }]}
                  />
                </Row>
                <Row label={t('layout.sticky')} help={t('layout.stickyHelp')}>
                  <Switch
                    aria-label={t('layout.sticky')}
                    checked={d.header.sticky}
                    onCheckedChange={(v) => set('header', { ...d.header, sticky: !!v })}
                  />
                </Row>
                <Row label={t('layout.footerColumns')} help={t('layout.footerHelp')}>
                  <Choice
                    label={t('layout.footerColumns')}
                    value={d.footer.columns}
                    onChange={(v) => set('footer', { columns: v })}
                    options={([1, 2, 3, 4] as const).map((n) => ({ value: n, label: String(n) }))}
                  />
                </Row>
              </CardContent>
            </Card>

            {links && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('use.title')}</CardTitle>
                  <CardDescription>{t('use.help')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <CopyLine text={`<link rel="stylesheet" href="${links.css}">`} />
                  <p className="text-xs text-muted-foreground">{t('use.json')}</p>
                  <CopyLine text={links.json} />
                </CardContent>
              </Card>
            )}
          </div>
        </ReadOnly>

        <div className="lg:sticky lg:top-4 lg:self-start space-y-2">
          <p className="text-sm font-medium">{t('preview.title')}</p>
          <p className="text-xs text-muted-foreground">{t('preview.help')}</p>
          <Preview d={d} />
        </div>
      </div>
    </div>
  );
}
