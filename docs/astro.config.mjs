// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';
import starlightImageZoom from 'starlight-image-zoom';

// KodeCommerce isn't launched yet: its pages are drafts (left out of real builds)
// and its sidebar group only shows in `astro dev`. At launch, remove `draft: true`
// from docs/src/content/docs/ecommpress/*.md and this check.
const showEcommpress = process.argv.includes('dev');

export default defineConfig({
  site: 'https://kodecms-docs.buildwithkode.com',
  integrations: [
    starlight({
      title: 'KodeCMS',
      description: 'The open-source, self-hosted headless CMS built on NestJS, Next.js and PostgreSQL.',
      favicon: '/favicon.ico',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/buildwithkode/kodecms' }],
      editLink: { baseUrl: 'https://github.com/buildwithkode/kodecms/edit/main/docs/' },
      lastUpdated: true,
      // Fails the build on a broken internal link or #anchor.
      // Click a screenshot to see it full size.
      plugins: [starlightLinksValidator({ errorOnLocalLinks: false }), starlightImageZoom()],
      customCss: ['@fontsource-variable/geist', './src/styles/theme.css'],
      components: {
        Header: './src/components/Header.astro',
        PageSidebar: './src/components/PageSidebar.astro',
      },
      sidebar: [
        {
          label: 'Basics',
          items: [
            { label: 'Getting Started', items: [{ autogenerate: { directory: 'getting-started' } }] },
            { label: 'Content Modeling', items: [{ autogenerate: { directory: 'content-modeling' } }] },
          ],
        },
        { label: 'Managing Content', items: [{ autogenerate: { directory: 'content' } }] },
        { label: 'APIs', items: [{ autogenerate: { directory: 'apis' } }] },
        { label: 'Access Control', items: [{ autogenerate: { directory: 'access-control' } }] },
        { label: 'Extending', items: [{ autogenerate: { directory: 'extending' } }] },
        ...(showEcommpress ? [{ label: 'KodeCommerce', items: [{ autogenerate: { directory: 'ecommpress' } }] }] : []),
        { label: 'CLI', items: [{ autogenerate: { directory: 'cli' } }] },
        { label: 'Deployment', items: [{ autogenerate: { directory: 'deployment' } }] },
        {
          label: 'Reference',
          items: [
            { autogenerate: { directory: 'reference' } },
            { label: 'Changelog', link: 'https://github.com/buildwithkode/kodecms/blob/main/CHANGELOG.md', attrs: { target: '_blank' } },
          ],
        },
      ],
    }),
  ],
});
