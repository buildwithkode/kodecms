'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  BarChart3, Bell, BookOpen, Boxes, Calendar, CreditCard, Database, FileText, Gift, Globe, Heart, Inbox,
  Landmark, LayoutDashboard, LineChart, List, Mail, MapPin, Megaphone, MessageSquare, Package, Percent, Puzzle,
  Receipt, Settings, Shield, ShoppingBag, ShoppingCart, Star, StickyNote, Store, Tag, Tags, Timer,
  Truck, Users, Wallet, Zap,
} from 'lucide-react';
import api from '@/lib/axios';
import { apiErrorMessage } from '@/lib/api-error';
import { canEdit, canView, type AccessUser } from '@/lib/access';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/**
 * What a plugin admin page gets (see backend plugin/plugin-admin-pages.ts): the
 * admin's own React, its UI components, the signed-in API client and toasts, so
 * pages look and behave like the rest of the admin. Plugins must use this React
 * (never bundle their own): two copies of React break hooks.
 *
 * Keep this list stable — published plugins depend on it. Add, don't rename.
 */
// 2: added `access`
export const PLUGIN_KIT_VERSION = 2;

export const pluginUi = {
  Button, Input, Textarea, Label, Badge, Switch, Checkbox, Separator, Skeleton,
  Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
  Tabs, TabsContent, TabsList, TabsTrigger,
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
  Alert, AlertDescription, AlertTitle,
};

/** Icons a manifest may name for its admin pages (anything else shows a puzzle piece). */
export const PLUGIN_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  BarChart3, Bell, BookOpen, Boxes, Calendar, CreditCard, Database, FileText, Gift, Globe, Heart, Inbox,
  Landmark, LayoutDashboard, LineChart, List, Mail, MapPin, Megaphone, MessageSquare, Package, Percent, Puzzle,
  Receipt, Settings, Shield, ShoppingBag, ShoppingCart, Star, StickyNote, Store, Tag, Tags, Timer,
  Truck, Users, Wallet, Zap,
};

export const pluginIcon = (name?: string | null) => (name && PLUGIN_ICONS[name]) || Puzzle;

export interface PluginPageInfo {
  pluginId: string;
  pluginName: string;
  path: string;
  label: string;
  icon: string | null;
  module: string | null;
  hidden: boolean;
}

/** The admin address of a plugin page. */
export const pluginPageHref = (pluginId: string, path: string) => `/p/${pluginId}${path ? `/${path}` : ''}`;

export interface PluginKit {
  version: number;
  React: typeof React;
  ui: typeof pluginUi;
  icons: typeof PLUGIN_ICONS;
  /** Axios instance for /api, signed in as the current user. */
  api: typeof api;
  toast: typeof toast;
  apiErrorMessage: typeof apiErrorMessage;
  /** Next.js Link (client-side navigation inside the admin). */
  Link: typeof Link;
  /** Go to another admin address. */
  navigate: (href: string) => void;
  /** Address of one of this plugin's pages, e.g. href('orders'). */
  href: (path?: string) => string;
  plugin: { id: string; name: string };
  page: { path: string; label: string; params: string[] };
  user: { id: number; email: string; role: string; name?: string | null } | null;
  /** The admin's interface language, e.g. 'en'. */
  locale: string;
  /** What the signed-in user may do in an admin module (Roles & permissions), e.g. access.canEdit('commerce'). */
  access: { canView: (module: string) => boolean; canEdit: (module: string) => boolean };
}

export function makePluginKit(opts: {
  page: PluginPageInfo;
  params: string[];
  navigate: (href: string) => void;
  user: (PluginKit['user'] & AccessUser) | null;
  locale: string;
}): PluginKit {
  return {
    version: PLUGIN_KIT_VERSION,
    React,
    ui: pluginUi,
    icons: PLUGIN_ICONS,
    api,
    toast,
    apiErrorMessage,
    Link,
    navigate: opts.navigate,
    href: (path = '') => pluginPageHref(opts.page.pluginId, path),
    plugin: { id: opts.page.pluginId, name: opts.page.pluginName },
    page: { path: opts.page.path, label: opts.page.label, params: opts.params },
    user: opts.user,
    locale: opts.locale,
    access: {
      canView: (module: string) => canView(opts.user, module),
      canEdit: (module: string) => canEdit(opts.user, module),
    },
  };
}

/**
 * Load a page's script: fetched with the user's token (the route checks access),
 * then imported from a blob: URL. The module must be self-contained.
 */
export async function loadPluginPage(pluginId: string, path: string): Promise<(kit: PluginKit) => React.ComponentType> {
  const res = await api.get<string>(`/plugins/${encodeURIComponent(pluginId)}/admin-script`, {
    params: { page: path },
    responseType: 'text',
    transformResponse: (d) => d,
  });
  const url = URL.createObjectURL(new Blob([res.data], { type: 'text/javascript' }));
  try {
    const mod = await import(/* webpackIgnore: true */ url);
    const factory = mod?.default;
    if (typeof factory !== 'function') throw new Error("The page's script has no default export function");
    return factory;
  } finally {
    URL.revokeObjectURL(url);
  }
}
