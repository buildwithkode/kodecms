import type { Metadata } from 'next';
import Link from 'next/link';
import { draftMode } from 'next/headers';
import { DraftBanner } from '@/components/DraftBanner';
import { designStyle, getDesign } from '@/lib/design';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Blog', template: '%s · Blog' },
  description: 'A blog powered by KodeCMS',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const draft = await draftMode();
  // Colours, fonts, corners, logo and header layout from the admin's Site design page.
  const design = await getDesign();
  const headerClass = ['site-header', design?.header.layout === 'center' && 'is-centered', design?.header.sticky && 'is-sticky']
    .filter(Boolean).join(' ');
  return (
    <html lang="en">
      <head>
        {design?.googleFontsUrl && <link rel="stylesheet" href={design.googleFontsUrl} />}
        {design && <style>{designStyle(design)}</style>}
      </head>
      <body>
        {draft.isEnabled && <DraftBanner />}
        <header className={headerClass}>
          <Link href="/" className="site-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {design?.logoUrl ? <img src={design.logoUrl} alt="Blog" /> : 'Blog'}
          </Link>
          <nav>
            <Link href="/posts">Posts</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-footer">Powered by KodeCMS</footer>
      </body>
    </html>
  );
}
