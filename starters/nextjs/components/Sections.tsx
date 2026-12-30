import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { cms } from '@/lib/cms';
import type { Section } from '@/lib/pages';
import { sanitizeRichText } from '@/lib/sanitize';

/*
 * One component per section type (the flexible field's layouts). A page from
 * KodeCMS is drawn by looking each of its sections up here, so editors can add,
 * reorder, duplicate and publish pages without a code change. To add a section
 * type: add the layout to the page type in KodeCMS, then a component here.
 * Layouts match KodeCMS's section library (Components → Add section library),
 * which the "Website" and "Agency" starter templates use.
 */

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
const image = (v: any) => str(v) ?? str(v?.url);

/** A Link field (`{ url, title, target }`); older sections may have a label + URL pair instead. */
function readLink(link: any, label?: unknown, url?: unknown): { url: string; text: string; newTab: boolean } | null {
  const href = str(link?.url) ?? str(url);
  if (!href) return null;
  return { url: href, text: str(link?.title) ?? str(label) ?? href, newTab: link?.target === '_blank' };
}

function Button({ link }: { link: ReturnType<typeof readLink> }) {
  if (!link) return null;
  return (
    <a className="button" href={link.url} {...(link.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {link.text}
    </a>
  );
}

const SECTIONS: Record<string, (s: Section) => ReactNode> = {
  hero: (s) => {
    const img = image(s.image);
    return (
      <section className="section hero">
        {str(s.heading) && <h1>{str(s.heading)}</h1>}
        {str(s.subheading) && <p className="lead">{str(s.subheading)}</p>}
        <Button link={readLink(s.button)} />
        {img && <img src={cms.imageUrl(img, { w: 1200, format: 'auto' })} alt="" />}
      </section>
    );
  },
  text: (s) => (
    <section className="section">
      {str(s.heading) && <h2>{str(s.heading)}</h2>}
      <div className="body" dangerouslySetInnerHTML={{ __html: sanitizeRichText(str(s.body)) }} />
    </section>
  ),
  image_text: (s) => {
    const img = image(s.image);
    return (
      <section className={`section image-text${s.image_side === 'right' ? ' image-right' : ''}`}>
        {img && <img src={cms.imageUrl(img, { w: 800, format: 'auto' })} alt={str(s.image_alt) ?? ''} loading="lazy" />}
        <div>
          {str(s.heading) && <h2>{str(s.heading)}</h2>}
          <div className="body" dangerouslySetInnerHTML={{ __html: sanitizeRichText(str(s.body)) }} />
        </div>
      </section>
    );
  },
  cta: (s) => (
    <section className="section cta">
      {str(s.heading) && <h2>{str(s.heading)}</h2>}
      {str(s.text) && <p>{str(s.text)}</p>}
      <Button link={readLink(s.button, s.button_label, s.button_url)} />
    </section>
  ),
  faq: (s) => {
    const items = Array.isArray(s.items) ? (s.items as any[]) : [];
    return (
      <section className="section faq">
        {str(s.heading) && <h2>{str(s.heading)}</h2>}
        {items.map((item, i) => (
          <details key={item?._id ?? i}>
            <summary>{str(item?.question)}</summary>
            <div className="body" dangerouslySetInnerHTML={{ __html: sanitizeRichText(str(item?.answer)) }} />
          </details>
        ))}
      </section>
    );
  },
  features: (s) => {
    const items = Array.isArray(s.items) ? (s.items as any[]) : [];
    const columns = ['2', '3', '4'].includes(String(s.columns)) ? Number(s.columns) : 3;
    return (
      <section className="section features">
        {str(s.heading) && <h2>{str(s.heading)}</h2>}
        {str(s.intro) && <p className="lead">{str(s.intro)}</p>}
        <div className="grid" style={{ '--columns': columns } as CSSProperties}>
          {items.map((item, i) => {
            const img = image(item?.image);
            return (
              <div key={item?._id ?? i} className="feature">
                {img && <img src={cms.imageUrl(img, { w: 600, format: 'auto' })} alt="" loading="lazy" />}
                {str(item?.title) && <h3>{str(item.title)}</h3>}
                {str(item?.text) && <p className="muted">{str(item.text)}</p>}
              </div>
            );
          })}
        </div>
      </section>
    );
  },
  testimonials: (s) => {
    const items = Array.isArray(s.items) ? (s.items as any[]) : [];
    return (
      <section className="section testimonials">
        {str(s.heading) && <h2>{str(s.heading)}</h2>}
        <div className="grid">
          {items.map((item, i) => {
            const photo = image(item?.photo);
            return (
              <figure key={item?._id ?? i} className="quote">
                {str(item?.quote) && <blockquote>{str(item.quote)}</blockquote>}
                <figcaption>
                  {photo && <img src={cms.imageUrl(photo, { w: 96, h: 96, fit: 'cover', format: 'auto' })} alt="" loading="lazy" />}
                  <span>
                    {str(item?.name) && <strong>{str(item.name)}</strong>}
                    {str(item?.role) && <span className="muted">{str(item.role)}</span>}
                  </span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </section>
    );
  },
  gallery: (s) => {
    const images = (Array.isArray(s.images) ? (s.images as any[]) : []).filter((g) => image(g?.image));
    return (
      <section className="section gallery">
        {str(s.heading) && <h2>{str(s.heading)}</h2>}
        <div className="grid">
          {images.map((g, i) => (
            <figure key={g?._id ?? i}>
              <img src={cms.imageUrl(image(g.image)!, { w: 600, format: 'auto' })} alt={str(g.alt) ?? ''} loading="lazy" />
              {str(g.caption) && <figcaption className="muted">{str(g.caption)}</figcaption>}
            </figure>
          ))}
        </div>
      </section>
    );
  },
};

/** A page's sections in order. Unknown section types are skipped (with a note while developing). */
export function Sections({ sections }: { sections: Section[] }) {
  return sections.map((section, i) => {
    const draw = section._layout ? SECTIONS[section._layout] : undefined;
    if (draw) return <Fragment key={section._key ?? i}>{draw(section)}</Fragment>;
    if (process.env.NODE_ENV !== 'production') {
      return (
        <p key={i} className="notice muted">
          No component for the section type <code>{section._layout ?? '(none)'}</code> — add one in components/Sections.tsx.
        </p>
      );
    }
    return null;
  });
}
