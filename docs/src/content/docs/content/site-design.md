---
title: Site design
description: Set your website's logo, colours, fonts, corners, buttons, header and footer once in the admin, and read them from your site as JSON or CSS variables.
sidebar:
  order: 13
---

**Settings → Site design** holds how your website looks: logo, colours, fonts, corner rounding, button style, header and footer. Your site reads it from the API, so a change in the admin shows on the website without a code change or a redeploy.

KodeCMS doesn't render your pages. The design is data your site uses, the same way it uses your content. The Next.js starter already does; for your own site, see [Using it in your site](#using-it-in-your-site).

## The settings

| Setting | Choices | Default |
|---|---|---|
| Logo | An image from the media library, or a link | None (the site shows its name) |
| Colours | `primary`, `accent`, `background`, `text`, `muted` | Indigo, amber, white, near-black, grey |
| Fonts | A heading font and a body font: the system font, or one of about 20 Google Fonts (Inter, Poppins, Playfair Display, Lora…) | System |
| Corners | `none`, `small`, `medium`, `large`, `full` (0, 4, 8, 16 px, pill) | Medium |
| Buttons | `solid` or `outline` | Solid |
| Header | Logo `left` or `center`; sticky or not | Left, sticky |
| Footer | 1 to 4 columns | 3 |

**Reset** puts everything back to the defaults.

Who can change it is set per role under **Users → Permissions**, module **Site design**: only admins can by default. Every change is in the audit log.

## Using it in your site

Two public endpoints, no login needed:

**`GET /api/design`**: the settings as JSON, with the values worked out for you:

```json
{
  "logoUrl": "https://cms.example.com/uploads/logo.svg",
  "colors": { "primary": "#4f46e5", "accent": "#f59e0b", "background": "#ffffff", "text": "#111827", "muted": "#6b7280" },
  "radiusPx": 8,
  "fontStacks": { "heading": "\"Poppins\", system-ui, sans-serif", "body": "system-ui, sans-serif" },
  "googleFontsUrl": "https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&display=swap",
  "button": { "style": "solid" },
  "header": { "layout": "left", "sticky": true },
  "footer": { "columns": 3 }
}
```

**`GET /api/design/tokens.css`**: the same as CSS custom properties, with the Google Fonts import included. Link it in your page's `<head>`:

```html
<link rel="stylesheet" href="https://cms.example.com/api/design/tokens.css" />
```

```css
:root {
  --np-color-primary: #4f46e5;
  --np-color-accent: #f59e0b;
  --np-color-background: #ffffff;
  --np-color-text: #111827;
  --np-color-muted: #6b7280;
  --np-font-heading: "Poppins", system-ui, sans-serif;
  --np-font-body: system-ui, sans-serif;
  --np-radius: 8px;
  --np-footer-columns: 3;
}
```

Then style with them, for example `button { background: var(--np-color-primary); border-radius: var(--np-radius); }`.

Both are cached for five minutes, so a change can take that long to show.

**Next.js starter.** It reads the design in `app/layout.tsx` (`lib/design.ts`), sets the CSS variables, loads the fonts and lays out the header and footer to match. With an older KodeCMS that has no Site design, it falls back to its own defaults.

## Ready-made page sections

To build pages from sections instead of one long text field, use the **section library**: **Components → Add section library**. It adds eight ready-made sections as components (hero, text, image and text, features, testimonials, questions, call to action and gallery), and can add a **Sections** field with all of them to a content type.

Each section uses the design above, and the Next.js starter draws every one of them (`components/Sections.tsx`), so a page built in the admin looks finished on the website. The `page` type of the **Agency** and **Website** templates uses the library too. See [Templates](/content/templates/).
