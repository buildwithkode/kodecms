import * as path from 'path';

/**
 * Plugins can add their own screens to the admin. A manifest lists them:
 *
 *   adminPages: [
 *     { path: '', label: 'Notes', icon: 'StickyNote', module: 'notes', script: 'admin/notes.js' },
 *     { path: 'settings', label: 'Note settings', script: 'admin/settings.js' },
 *   ]
 *
 * The admin shows each page in the sidebar and at /p/<plugin-id>/<path>. The
 * script is one pre-built ES module (no imports of its own: bundle everything)
 * whose default export receives the admin's kit — its React, UI components,
 * API client, toasts — and returns the page component:
 *
 *   export default function page(np) {
 *     const h = np.React.createElement;
 *     return function Notes() { return h(np.ui.Card, null, 'Hello'); };
 *   }
 *
 * `module` is one of the plugin's `adminModules`: roles that can view it see
 * the page. A page without one is for admins only. The script is served by
 * GET /api/plugins/<id>/admin-script?page=<path> to signed-in users allowed
 * to see the page, only while the plugin is on.
 *
 * Scripts come from the plugin's own folder: an uploaded package's unpacked
 * files, or `adminDir` (an absolute path, usually `path.join(__dirname, …)`)
 * for a bundled plugin. Not a sandbox: plugin code already runs with full
 * access on the server, and its pages run with the signed-in user's rights.
 */
export interface PluginAdminPage {
  /** Address under /p/<plugin-id>/: '' for the plugin's main page, or e.g. 'orders/settings'. */
  path: string;
  /** Sidebar and page title. */
  label: string;
  /** A lucide-react icon name, e.g. 'ShoppingBag'. */
  icon?: string;
  /** An `adminModules` key; roles that can view it see the page. None: admins only. */
  module?: string;
  /** The page's ES module, relative to the plugin's folder, e.g. 'admin/orders.js'. */
  script: string;
  /** Leave out of the sidebar (reached from another page's links). */
  hidden?: boolean;
}

export const ADMIN_PAGE_PATH = /^(|[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*)$/;
const SCRIPT = /^[A-Za-z0-9_][A-Za-z0-9_./-]*\.m?js$/;

/** Problems with a manifest's adminPages (empty = fine). */
export function adminPageProblems(pages: unknown, adminModules: Array<{ key: string }> = []): string[] {
  if (pages === undefined) return [];
  if (!Array.isArray(pages)) return ['"adminPages" must be a list'];
  const problems: string[] = [];
  const seen = new Set<string>();
  const modules = new Set(adminModules.map((m) => m.key));
  pages.forEach((p: any, i) => {
    const at = `adminPages[${i}]`;
    if (!p || typeof p.path !== 'string' || p.path.length > 100 || !ADMIN_PAGE_PATH.test(p.path)) {
      problems.push(`${at}.path must be '' or lowercase words joined by "-" and "/" (e.g. "orders/settings")`);
    } else if (seen.has(p.path)) problems.push(`two admin pages use the path "${p.path}"`);
    else seen.add(p.path);
    if (!p || typeof p.label !== 'string' || !p.label.trim() || p.label.length > 100) problems.push(`${at}.label is required`);
    if (p?.icon !== undefined && (typeof p.icon !== 'string' || p.icon.length > 50)) problems.push(`${at}.icon must be an icon name`);
    if (p?.module !== undefined && !modules.has(p.module)) problems.push(`${at}.module "${p.module}" is not one of the plugin's adminModules`);
    if (!p || typeof p.script !== 'string' || !SCRIPT.test(p.script) || p.script.split('/').includes('..')) {
      problems.push(`${at}.script must be a .js file inside the plugin, e.g. "admin/page.js"`);
    }
  });
  return problems;
}

/** Absolute path of a page's script, or null when it would leave the plugin's folder. */
export function adminScriptPath(root: string, script: string): string | null {
  const base = path.resolve(root);
  const file = path.resolve(base, script);
  return file.startsWith(base + path.sep) ? file : null;
}

/** What the admin needs about a page (never the file path). */
export const publicAdminPage = (p: PluginAdminPage) => ({
  path: p.path,
  label: p.label,
  icon: p.icon ?? null,
  module: p.module ?? null,
  hidden: !!p.hidden,
});
