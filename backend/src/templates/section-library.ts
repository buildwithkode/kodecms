/**
 * The section library: ready-made page sections, each a component (`section_<name>`)
 * used as a layout of a page's flexible "Sections" field. Editors stack them to build
 * pages; the website draws each by its layout name (the Next.js starter's
 * components/Sections.tsx). Installed from Components → Add section library
 * (POST /api/templates/sections/install) and by the Website and Agency templates.
 *
 * The first five keep the field names of the Website template's original inline
 * layouts, so pages and sites built on those keep working.
 */

const text = (name: string, label: string, extra: Record<string, any> = {}) => ({ name, label, type: 'text', ...extra });
const area = (name: string, label: string) => ({ name, label, type: 'textarea' });
const rich = (name: string, label: string) => ({ name, label, type: 'richtext' });
const image = (name: string, label: string) => ({ name, label, type: 'image' });
const link = (name: string, label: string) => ({ name, label, type: 'link' });
const list = (name: string, label: string, subFields: any[]) => ({ name, label, type: 'repeater', options: { subFields } });

export interface LibrarySection {
  /** The flexible layout's name: what entries store in `_layout` and the website keys on. */
  layout: string;
  label: string;
  component: { name: string; displayName: string; description: string; fields: any[] };
}

const section = (layout: string, label: string, description: string, fields: any[]): LibrarySection => ({
  layout,
  label,
  component: { name: `section_${layout}`, displayName: `Section: ${label}`, description, fields },
});

export const SECTION_LIBRARY: LibrarySection[] = [
  section('hero', 'Hero', 'Big heading at the top of a page, with a line of text, a button and an image', [
    text('heading', 'Heading'), area('subheading', 'Subheading'), link('button', 'Button'), image('image', 'Image'),
  ]),
  section('text', 'Text', 'A heading and formatted text', [text('heading', 'Heading'), rich('body', 'Body')]),
  section('image_text', 'Image and text', 'An image beside a heading and text', [
    text('heading', 'Heading'),
    rich('body', 'Body'),
    image('image', 'Image'),
    text('image_alt', 'Image description'),
    { name: 'image_side', label: 'Image side', type: 'select', options: { choices: ['left', 'right'] } },
  ]),
  section('features', 'Features', 'A grid of short points, each with a title, text and optional image', [
    text('heading', 'Heading'),
    area('intro', 'Intro'),
    list('items', 'Features', [text('title', 'Title'), area('text', 'Text'), image('image', 'Image')]),
    { name: 'columns', label: 'Columns', type: 'select', options: { choices: ['2', '3', '4'] } },
  ]),
  section('testimonials', 'Testimonials', 'Quotes from customers, with their name and photo', [
    text('heading', 'Heading'),
    list('items', 'Quotes', [area('quote', 'Quote'), text('name', 'Name'), text('role', 'Role or company'), image('photo', 'Photo')]),
  ]),
  section('faq', 'Questions', 'Questions and answers that open when clicked', [
    text('heading', 'Heading'),
    list('items', 'Questions', [text('question', 'Question'), rich('answer', 'Answer')]),
  ]),
  section('cta', 'Call to action', 'A short message with a button', [text('heading', 'Heading'), area('text', 'Text'), link('button', 'Button')]),
  section('gallery', 'Gallery', 'A grid of images with optional captions', [
    text('heading', 'Heading'),
    list('images', 'Images', [image('image', 'Image'), text('alt', 'Image description'), text('caption', 'Caption')]),
  ]),
];

/** The flexible field that offers every library section as a layout. */
export function sectionsField(name = 'sections', label = 'Sections') {
  return {
    name,
    label,
    type: 'flexible',
    options: {
      layouts: SECTION_LIBRARY.map((s) => ({ name: s.layout, label: s.label, component: s.component.name, fields: s.component.fields })),
    },
  };
}
