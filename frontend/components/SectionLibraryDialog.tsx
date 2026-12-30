'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'use-intl';
import { Check, LayoutTemplate, Loader2 } from 'lucide-react';
import api from '@/lib/axios';
import { apiErrorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface LibrarySection { layout: string; label: string; description: string; component: string; installed: boolean }
interface ContentTypeRow { id: number; name: string; displayName?: string | null; schema?: Array<{ name: string }> }

const NONE = 'none';

/**
 * Components → Add section library: creates the ready-made page sections as
 * components (POST /api/templates/sections/install), and can add a "Sections"
 * field that offers all of them to a content type in the same step.
 */
export function SectionLibraryButton({ onInstalled }: { onInstalled?: () => void }) {
  const t = useTranslations('sectionLibrary');
  const [open, setOpen] = useState(false);
  const [sections, setSections] = useState<LibrarySection[] | null>(null);
  const [types, setTypes] = useState<ContentTypeRow[]>([]);
  const [target, setTarget] = useState<string>(NONE);
  const [field, setField] = useState('sections');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSections(null);
    Promise.all([api.get<LibrarySection[]>('/templates/sections'), api.get<any>('/content-types')])
      .then(([lib, ct]) => {
        setSections(lib.data);
        setTypes(Array.isArray(ct.data) ? ct.data : ct.data?.data ?? []);
      })
      .catch((err) => toast.error(apiErrorMessage(err, t('loadFailed'))));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = types.find((c) => String(c.id) === target);
  const fieldTaken = !!chosen?.schema?.some((f) => f.name === field.trim());
  const fieldValid = /^[a-z_][a-z0-9_]*$/.test(field.trim());
  const allInstalled = !!sections?.length && sections.every((s) => s.installed);
  const canInstall = !!sections && (target === NONE ? !allInstalled : fieldValid && !fieldTaken);

  const install = async () => {
    setBusy(true);
    try {
      const { data } = await api.post('/templates/sections/install', {
        ...(target !== NONE ? { contentTypeId: Number(target), field: field.trim() } : {}),
      });
      toast.success(data.contentType
        ? t('doneWithField', { count: data.created.length, type: chosen?.displayName || chosen?.name || '' })
        : t('done', { count: data.created.length }));
      setOpen(false);
      onInstalled?.();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('failed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" className="shrink-0" onClick={() => setOpen(true)}>
        <LayoutTemplate className="h-4 w-4 mr-1.5" /> {t('button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>
          {!sections ? (
            <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : (
            <div className="space-y-4">
              <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {sections.map((s) => (
                  <li key={s.layout} className="flex items-start justify-between gap-3 rounded-md border px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{s.label}</p>
                      <p className="text-xs text-muted-foreground">{s.description}</p>
                    </div>
                    {s.installed && (
                      <span className="flex shrink-0 items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3.5 w-3.5" />{t('added')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <div className="space-y-2">
                <p className="text-sm font-medium">{t('addTo')}</p>
                <p className="text-xs text-muted-foreground">{t('addToHelp')}</p>
                <Select value={target} onValueChange={(v) => setTarget(String(v))}>
                  <SelectTrigger className="w-full" aria-label={t('addTo')}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t('noType')}</SelectItem>
                    {types.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.displayName || c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {target !== NONE && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium" htmlFor="section-field">{t('fieldName')}</label>
                    <Input id="section-field" value={field} onChange={(e) => setField(e.target.value)} className="font-mono" />
                    {!fieldValid && <p className="text-xs text-destructive">{t('fieldInvalid')}</p>}
                    {fieldValid && fieldTaken && <p className="text-xs text-destructive">{t('fieldTaken', { name: field.trim() })}</p>}
                  </div>
                )}
              </div>
              {allInstalled && target === NONE && <p className="text-xs text-muted-foreground">{t('allAdded')}</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('cancel')}</Button>
            <Button onClick={install} disabled={!canInstall || busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}{t('install')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
