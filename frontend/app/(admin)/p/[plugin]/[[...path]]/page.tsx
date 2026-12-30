'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'use-intl';
import { Loader2 } from 'lucide-react';
import { usePlugins } from '@/context/PluginContext';
import { useAuth } from '@/context/AuthContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { canView } from '@/lib/access';
import { apiErrorMessage } from '@/lib/api-error';
import { loadPluginPage, makePluginKit, pluginIcon, type PluginPageInfo } from '@/lib/plugin-admin-kit';

/**
 * A plugin's admin page: /p/<plugin>/<page path>/<params…>. The longest page
 * path that matches wins; what follows it reaches the page as kit.page.params
 * (e.g. /p/shop/orders/42 → page "orders", params ["42"]).
 */
export default function PluginAdminPage() {
  const t = useTranslations('pluginPages');
  const params = useParams<{ plugin: string; path?: string[] }>();
  const router = useRouter();
  const locale = useLocale();
  const { user } = useAuth();
  const { adminPages, loadingPlugins } = usePlugins();
  const segments = useMemo(() => (params.path ?? []).map(decodeURIComponent), [params.path]);

  const match = useMemo(() => {
    let best: PluginPageInfo | null = null;
    for (const p of adminPages) {
      if (p.pluginId !== params.plugin) continue;
      const parts = p.path ? p.path.split('/') : [];
      if (parts.every((s, i) => segments[i] === s) && (!best || parts.length > (best.path ? best.path.split('/').length : 0))) best = p;
    }
    return best;
  }, [adminPages, params.plugin, segments]);
  const rest = useMemo(() => (match ? segments.slice(match.path ? match.path.split('/').length : 0) : []), [match, segments]);
  const allowed = !!match && !!user && (match.module ? canView(user, match.module) : user.role === 'admin');

  const [Page, setPage] = useState<React.ComponentType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = match ? `${match.pluginId}/${match.path}` : '';

  // One kit object per page, updated in place so a page sees new params without reloading.
  const kit = useMemo(
    () => match ? makePluginKit({ page: match, params: rest, navigate: (href) => router.push(href), user: user ?? null, locale }) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  if (kit) kit.page.params = rest;

  useEffect(() => {
    if (!match || !allowed || !kit) return;
    let alive = true;
    setPage(null);
    setError(null);
    loadPluginPage(match.pluginId, match.path)
      .then((factory) => {
        if (!alive) return;
        // The factory runs once per page load; params are read live from the kit object.
        const component = factory(kit);
        if (typeof component !== 'function') throw new Error('The page script did not return a component');
        setPage(() => component);
      })
      .catch((err) => alive && setError(apiErrorMessage(err, err?.message || t('loadFailed'))));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, allowed]);


  if (loadingPlugins) return <Spinner />;
  if (!match) return <Message title={t('notFound')} text={t('notFoundHint')} />;
  if (!allowed) return <Message title={t('noAccess')} text={t('noAccessHint')} />;
  if (error) return <Message title={t('loadFailed')} text={error} />;
  if (!Page) return <Spinner />;
  const Icon = pluginIcon(match.icon);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2"><Icon className="h-6 w-6" />{match.label}</h1>
      <ErrorBoundary label={match.label}>
        <Page key={rest.join('/')} />
      </ErrorBoundary>
    </div>
  );
}

function Spinner() {
  return <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
