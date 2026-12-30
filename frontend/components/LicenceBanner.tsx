'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { KeyRound, X } from 'lucide-react';
import { usePlugins } from '@/context/PluginContext';
import { useAuth } from '@/context/AuthContext';
import { licenceNeedsAttention } from '@/components/PluginLicencePanel';

const DISMISS_KEY = 'np_licence_banner_hidden';

/**
 * Admin-only reminder when a paid plugin's licence needs attention (trial ending,
 * expired, rejected). Hidden for the rest of the browser session when dismissed;
 * it comes back when the set of problems changes. Never shown to other roles.
 */
export function LicenceBanner() {
  const t = useTranslations('pluginLicence');
  const { user } = useAuth();
  const { licences } = usePlugins();
  const problems = user?.role === 'admin' ? licences.filter((l) => licenceNeedsAttention(l.licence)) : [];
  const signature = problems.map((p) => `${p.pluginId}:${p.licence.state}`).join(',');
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    try { setHidden(sessionStorage.getItem(DISMISS_KEY) === signature); } catch { setHidden(false); }
  }, [signature]);

  if (!problems.length || hidden) return null;
  const first = problems[0];
  return (
    <div role="status" className="mb-4 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
      <KeyRound className="h-4 w-4 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">
        <p>{t('banner', { name: first.pluginName, message: first.licence.message })}</p>
        {problems.length > 1 && (
          <p className="text-xs opacity-80">{problems.slice(1).map((p) => `${p.pluginName}: ${t(`state.${p.licence.state}`)}`).join(' · ')}</p>
        )}
      </div>
      <Link href="/plugins" className="shrink-0 font-medium underline-offset-2 hover:underline">{t('bannerAction')}</Link>
      <button
        type="button"
        aria-label={t('bannerDismiss')}
        title={t('bannerDismiss')}
        className="shrink-0 rounded p-0.5 hover:bg-amber-500/20"
        onClick={() => { try { sessionStorage.setItem(DISMISS_KEY, signature); } catch { /* private mode */ } setHidden(true); }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
