'use client';

import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { type LucideIcon } from 'lucide-react';
import Cookies from 'js-cookie';
import api from '@/lib/axios';
import type { PluginPageInfo } from '@/lib/plugin-admin-kit';
import type { LicenceInfo } from '@/components/PluginLicencePanel';

// ─── Plugin slot types ────────────────────────────────────────────────────────

/** A nav item a plugin can inject into the admin sidebar */
export interface PluginNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Which sidebar group to append to. Defaults to a new 'Plugins' group. */
  group?: string;
  adminOnly?: boolean;
  /** Module key (manifest `adminModules`) — shown only to roles that can view it. */
  module?: string;
}

/** A widget a plugin can inject into the admin dashboard */
export interface PluginDashboardWidget {
  id: string;
  component: React.ComponentType;
  /** Lower numbers render first. Defaults to 99. */
  order?: number;
}

/** A custom field type renderer a plugin can register for the entry form */
export interface PluginFieldType {
  /** Must be unique and match the 'type' stored in the content type schema */
  type: string;
  /** Human-readable label shown in the field type picker */
  label: string;
  component: React.ComponentType<{
    field: Record<string, any>;
    value: any;
    onChange: (value: any) => void;
    disabled?: boolean;
  }>;
}

/** A plugin registration — pass this to PluginContext.register() */
export interface PluginRegistration {
  id: string;
  navItems?: PluginNavItem[];
  dashboardWidgets?: PluginDashboardWidget[];
  fieldTypes?: PluginFieldType[];
}

// ─── Context ──────────────────────────────────────────────────────────────────

interface PluginContextType {
  /** Register a plugin's slots. Called once per plugin on app mount. */
  register: (plugin: PluginRegistration) => void;
  navItems: PluginNavItem[];
  dashboardWidgets: PluginDashboardWidget[];
  fieldTypes: PluginFieldType[];
  enabledPluginIds: string[];
  isPluginEnabled: (pluginId: string) => boolean;
  /** Admin pages of the plugins that are on (not yet filtered by access). */
  adminPages: PluginPageInfo[];
  /** Licence status of paid plugins (filled for admins only). */
  licences: Array<{ pluginId: string; pluginName: string; licence: LicenceInfo }>;
  loadingPlugins: boolean;
  refreshPlugins: () => Promise<void>;
}

const PluginContext = createContext<PluginContextType>({
  register: () => {},
  navItems: [],
  dashboardWidgets: [],
  fieldTypes: [],
  enabledPluginIds: [],
  isPluginEnabled: () => false,
  adminPages: [],
  licences: [],
  loadingPlugins: true,
  refreshPlugins: async () => {},
});

export const PluginProvider = ({ children }: { children: ReactNode }) => {
  const [navItems, setNavItems] = useState<PluginNavItem[]>([]);
  const [dashboardWidgets, setDashboardWidgets] = useState<PluginDashboardWidget[]>([]);
  const [fieldTypes, setFieldTypes] = useState<PluginFieldType[]>([]);
  const [enabledPluginIds, setEnabledPluginIds] = useState<string[]>([]);
  const [adminPages, setAdminPages] = useState<PluginPageInfo[]>([]);
  const [licences, setLicences] = useState<PluginContextType['licences']>([]);
  const [loadingPlugins, setLoadingPlugins] = useState(true);

  const refreshPlugins = useCallback(async () => {
    // Only attempt to fetch plugins when an authenticated session exists.
    // Public routes (/login, /forgot-password, /docs) do not require plugin slots.
    const token = Cookies.get('np_token');
    if (!token) {
      setLoadingPlugins(false);
      return;
    }
    try {
      const res = await api.get('/plugins');
      const plugins: Array<{ id: string; name: string; enabled: boolean; licence?: LicenceInfo | null; adminPages?: Array<Omit<PluginPageInfo, 'pluginId' | 'pluginName'>> }> = res.data?.plugins || [];
      const enabledIds = plugins.filter((p) => p.enabled).map((p) => p.id);
      setEnabledPluginIds(enabledIds);
      setAdminPages(plugins.filter((p) => p.enabled).flatMap((p) =>
        (p.adminPages ?? []).map((page) => ({ ...page, pluginId: p.id, pluginName: p.name }))));
      setLicences(plugins.filter((p) => p.licence).map((p) => ({ pluginId: p.id, pluginName: p.name, licence: p.licence! })));
    } catch {
      // Unauthenticated or network error
    } finally {
      setLoadingPlugins(false);
    }
  }, []);

  useEffect(() => {
    refreshPlugins();
  }, [refreshPlugins]);

  const isPluginEnabled = useCallback(
    (pluginId: string) => enabledPluginIds.includes(pluginId),
    [enabledPluginIds],
  );

  const register = useCallback((plugin: PluginRegistration) => {
    if (plugin.navItems?.length)       setNavItems((prev) => [...prev, ...plugin.navItems!]);
    if (plugin.dashboardWidgets?.length) setDashboardWidgets((prev) => [...prev, ...plugin.dashboardWidgets!]);
    if (plugin.fieldTypes?.length)     setFieldTypes((prev) => [...prev, ...plugin.fieldTypes!]);
  }, []);

  return (
    <PluginContext.Provider
      value={{
        register,
        navItems,
        dashboardWidgets,
        fieldTypes,
        enabledPluginIds,
        isPluginEnabled,
        adminPages,
        licences,
        loadingPlugins,
        refreshPlugins,
      }}
    >
      {children}
    </PluginContext.Provider>
  );
};

export const usePlugins = () => useContext(PluginContext);
