import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanDatabase, registerAdmin } from './helpers';
import { SECTION_LIBRARY } from '../src/templates/section-library';

describe('Section library (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let typeId: number;
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    await cleanDatabase(app);
    token = await registerAdmin(app);
    const ct = await http().post('/api/content-types').set(auth())
      .send({ name: 'landing', schema: [{ name: 'title', label: 'Title', type: 'text' }] }).expect(201);
    typeId = ct.body.id;
  });

  afterAll(async () => {
    await cleanDatabase(app);
    await app.close();
  });

  it('lists the eight sections, none installed yet', async () => {
    const res = await http().get('/api/templates/sections').set(auth()).expect(200);
    expect(res.body.map((s: any) => s.layout)).toEqual(['hero', 'text', 'image_text', 'features', 'testimonials', 'faq', 'cta', 'gallery']);
    expect(res.body.every((s: any) => s.installed === false)).toBe(true);
    await http().get('/api/templates/sections').expect(401);
  });

  it('installs the components and a Sections field on a content type', async () => {
    const res = await http().post('/api/templates/sections/install').set(auth()).send({ contentTypeId: typeId }).expect(201);
    expect(res.body.created).toHaveLength(8);
    expect(res.body.contentType).toEqual({ id: typeId, name: 'landing', field: 'sections' });
    const ct = (await http().get(`/api/content-types/${typeId}`).set(auth()).expect(200)).body;
    const field = ct.schema.find((f: any) => f.name === 'sections');
    expect(field.type).toBe('flexible');
    const features = field.options.layouts.find((l: any) => l.name === 'features');
    expect(features.component).toBe('section_features');
    expect(features.fields.map((f: any) => f.name)).toEqual(['heading', 'intro', 'items', 'columns']);
    const comps = (await http().get('/api/components').set(auth()).expect(200)).body;
    const names = (Array.isArray(comps) ? comps : comps.data).map((c: any) => c.name);
    for (const s of SECTION_LIBRARY) expect(names).toContain(s.component.name);
  });

  it('pages built from the new sections save and read back publicly', async () => {
    await http().post('/api/entries').set(auth()).send({
      contentTypeId: typeId,
      slug: 'spring',
      status: 'published',
      data: {
        title: 'Spring',
        sections: [
          { _layout: 'features', heading: 'Why us', columns: '3', items: [{ title: 'Fast', text: 'Quick delivery' }] },
          { _layout: 'testimonials', items: [{ quote: 'Lovely!', name: 'Asha', role: 'Customer' }] },
          { _layout: 'gallery', images: [{ image: '/uploads/a.jpg', alt: 'A shop window', caption: 'Our shop' }] },
        ],
      },
    }).expect(201);
    const page = (await http().get('/api/landing/spring').expect(200)).body;
    const data = page.data ?? page;
    expect(data.sections.map((s: any) => s._layout)).toEqual(['features', 'testimonials', 'gallery']);
    expect(data.sections[2].images[0].caption).toBe('Our shop');
  });

  it('installing again keeps the existing components and refuses a duplicate field', async () => {
    const again = await http().post('/api/templates/sections/install').set(auth()).send({}).expect(201);
    expect(again.body).toMatchObject({ created: [], contentType: null });
    expect(again.body.kept).toHaveLength(8);
    const dup = await http().post('/api/templates/sections/install').set(auth()).send({ contentTypeId: typeId }).expect(409);
    expect(dup.body.message).toMatch(/already has a field named "sections"/);
    const listed = (await http().get('/api/templates/sections').set(auth()).expect(200)).body;
    expect(listed.every((s: any) => s.installed)).toBe(true);
  });

  it('a different field name works, and bad names are refused', async () => {
    await http().post('/api/templates/sections/install').set(auth()).send({ contentTypeId: typeId, field: 'Page Builder!' }).expect(400);
    await http().post('/api/templates/sections/install').set(auth()).send({ contentTypeId: typeId, field: 'more_sections' }).expect(201);
    await http().post('/api/templates/sections/install').set(auth()).send({ contentTypeId: 99999 }).expect(404);
  });
});
