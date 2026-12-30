'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { toast } from 'sonner';
import { KeyRound, RefreshCw, ExternalLink, Loader2 } from 'lucide-react';
import api from '@/lib/axios';
import { apiErrorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** GET /api/plugins → plugins[].licence (admins only); see backend plugin/plugin-licence.ts. */
export interface LicenceInfo {
  state: 'valid' | 'expiring' | 'trial' | 'expired' | 'invalid' | 'unverified';
  message: string;
  hasKey: boolean;
  keyHint: string | null;
  expiresAt: string | null;
  tier: string | null;
  trialEndsAt: string | null;
  daysLeft: number | null;
  checkedAt: string | null;
  lastError: string | null;
  purchaseUrl: string | null;
  updatesAllowed: boolean;
}

const TONE: Record<LicenceInfo['state'], string> = {
  valid: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  trial: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400',
  unverified: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400',
  expiring: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  expired: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  invalid: 'border-destructive/30 bg-destructive/10 text-destructive',
};

/** Whether a licence state deserves the admin reminder banner. */
export const licenceNeedsAttention = (l?: LicenceInfo | null) =>
  !!l && (l.state === 'expired' || l.state === 'invalid' || l.state === 'expiring' || (l.state === 'trial' && (l.daysLeft ?? 99) <= 3));

/** Licence status, key entry and checks for one paid plugin (Plugins page, admins). */
export function PluginLicencePanel({ pluginId, pluginName, licence, onChanged }: {
  pluginId: string;
  pluginName: string;
  licence: LicenceInfo;
  onChanged: () => void;
}) {
  const t = useTranslations('pluginLicence');
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'save' | 'check' | 'remove' | null>(null);

  const run = async (what: 'save' | 'check' | 'remove') => {
    setBusy(what);
    try {
      const res = what === 'save'
        ? await api.put(`/plugins/${pluginId}/licence`, { key: key.trim() })
        : what === 'check'
          ? await api.post(`/plugins/${pluginId}/licence/check`)
          : await api.delete(`/plugins/${pluginId}/licence`);
      const s: LicenceInfo = res.data;
      if (s.lastError) toast.warning(t('notChecked', { reason: s.lastError }));
      else if (what === 'save') toast.success(t('saved'));
      else if (what === 'remove') toast.success(t('removed'));
      else toast.success(t('checked'));
      if (what === 'save') { setOpen(false); setKey(''); }
      onChanged();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('failed')));
    } finally {
      setBusy(null);
    }
  };

  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '');

  return (
    <div className={`mb-3 rounded-md border px-2.5 py-2 text-xs ${TONE[licence.state]}`}>
      <div className="flex items-start gap-1.5">
        <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-medium">
            {t(`state.${licence.state}`)}
            {licence.tier && licence.hasKey && <span className="ml-1 font-normal opacity-80">· {licence.tier}</span>}
            {licence.keyHint && <span className="ml-1 font-mono font-normal opacity-80">· …{licence.keyHint}</span>}
          </p>
          <p className="opacity-90">{licence.message}</p>
          {licence.expiresAt && licence.hasKey && <p className="opacity-80">{t('expires', { date: date(licence.expiresAt) })}</p>}
          {!licence.updatesAllowed && <p className="opacity-90">{t('stillWorks')}</p>}
          {licence.lastError && <p className="opacity-80">{t('lastError', { reason: licence.lastError })}</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" className="h-7 text-xs px-2" onClick={() => setOpen(true)}>
          {licence.hasKey ? t('changeKey') : t('enterKey')}
        </Button>
        {licence.hasKey && (
          <Button size="sm" variant="ghost" className="h-7 text-xs px-2" disabled={!!busy} onClick={() => run('check')}>
            {busy === 'check' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}
            {t('checkNow')}
          </Button>
        )}
        {licence.hasKey && (
          <Button size="sm" variant="ghost" className="h-7 text-xs px-2" disabled={!!busy} onClick={() => run('remove')}>
            {t('removeKey')}
          </Button>
        )}
        {licence.purchaseUrl && !(licence.state === 'valid') && (
          <a href={licence.purchaseUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 items-center gap-1 px-2 font-medium underline-offset-2 hover:underline">
            {t('buy')} <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      <Dialog open={open} onOpenChange={(o) => { if (!busy) setOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('dialogTitle', { name: pluginName })}</DialogTitle>
            <DialogDescription>{t('dialogHint')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); if (key.trim()) run('save'); }} className="space-y-2">
            <Label htmlFor={`licence-${pluginId}`}>{t('keyLabel')}</Label>
            <Input id={`licence-${pluginId}`} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} className="font-mono" autoFocus />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={!!busy}>{t('cancel')}</Button>
              <Button type="submit" disabled={!key.trim() || !!busy}>
                {busy === 'save' && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                {t('save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
