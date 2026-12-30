import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ContentTypeService } from '../content-type/content-type.service';
import { EntriesService } from '../entries/entries.service';
import { STARTER_TEMPLATES, StarterTemplate } from './starter-templates';
import { ComponentsService } from '../components/components.service';
import { SECTION_LIBRARY, sectionsField } from './section-library';

const REF = /^@([a-z0-9_]+)\/([a-z0-9-]+)$/;

const LIBRARY_COMPONENTS = new Set(SECTION_LIBRARY.map((s) => s.component.name));
const usesSectionLibrary = (schema: any[]) =>
  schema.some((f) => f?.type === 'flexible' && (f.options?.layouts ?? []).some((l: any) => LIBRARY_COMPONENTS.has(l?.component)));

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contentTypes: ContentTypeService,
    private readonly entries: EntriesService,
    private readonly components: ComponentsService,
  ) {}

  list() {
    return STARTER_TEMPLATES.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      contentTypes: t.contentTypes.map((c) => ({ name: c.name, displayName: c.displayName, fields: c.schema.length })),
      entries: t.entries.length,
    }));
  }

  /**
   * Create the template's content types and sample entries (published).
   * Refuses up front if any of its content type names is taken, so a template
   * is never half-applied over existing content.
   */
  async apply(id: string, actorId?: number, options: { sampleContent?: boolean } = {}) {
    const template = this.get(id);
    const names = template.contentTypes.map((c) => c.name);
    const taken = await this.prisma.contentType.findMany({ where: { name: { in: names } }, select: { name: true } });
    if (taken.length) {
      throw new ConflictException(`These content types already exist: ${taken.map((t) => t.name).join(', ')}`);
    }

    // Templates whose pages use the section library get its components first.
    if (template.contentTypes.some((ct) => usesSectionLibrary(ct.schema))) await this.createSectionComponents();

    const created = new Map<string, { id: number; schema: any[] }>();
    for (const ct of template.contentTypes) {
      const row = await this.contentTypes.create({ name: ct.name, displayName: ct.displayName, schema: ct.schema, ...(ct.urlPattern ? { urlPattern: ct.urlPattern } : {}), ...(ct.reservedSlugs ? { reservedSlugs: ct.reservedSlugs } : {}) } as any);
      created.set(ct.name, { id: row.id, schema: ct.schema });
    }
    for (const { type, field } of template.reverseFields ?? []) {
      const ct = created.get(type)!;
      ct.schema = [...ct.schema, field];
      await this.contentTypes.update(ct.id, { schema: ct.schema } as any, actorId);
    }

    let entryCount = 0;
    if (options.sampleContent !== false) {
      const publicIds = new Map<string, string>();
      const resolve = (v: any): any => {
        if (Array.isArray(v)) return v.map(resolve);
        if (typeof v === 'string') {
          const m = REF.exec(v);
          if (m) return publicIds.get(`${m[1]}/${m[2]}`) ?? null;
        }
        return v;
      };
      for (const e of template.entries) {
        const data = Object.fromEntries(Object.entries(e.data).map(([k, v]) => [k, resolve(v)]));
        const entry: any = await this.entries.create(
          { contentTypeId: created.get(e.type)!.id, slug: e.slug, status: 'published', data } as any,
          actorId,
          'admin',
        );
        publicIds.set(`${e.type}/${e.slug}`, entry.publicId);
        entryCount++;
      }
    }

    return {
      template: template.id,
      contentTypes: [...created].map(([name, { id }]) => ({ id, name })),
      entries: entryCount,
    };
  }

  /** The section library, with whether each section's component exists here. */
  async sectionLibrary() {
    const existing = new Set((await this.prisma.component.findMany({ select: { name: true } })).map((c) => c.name));
    return SECTION_LIBRARY.map((s) => ({
      layout: s.layout,
      label: s.label,
      description: s.component.description,
      component: s.component.name,
      installed: existing.has(s.component.name),
    }));
  }

  /** Create the library components that don't exist yet; ones that do are left as they are. */
  private async createSectionComponents() {
    const existing = new Set((await this.prisma.component.findMany({ select: { name: true } })).map((c) => c.name));
    const created: string[] = [];
    const kept: string[] = [];
    for (const s of SECTION_LIBRARY) {
      if (existing.has(s.component.name)) { kept.push(s.component.name); continue; }
      await this.components.create(s.component as any);
      created.push(s.component.name);
    }
    return { created, kept };
  }

  /**
   * Add the section library: its components, and optionally a "Sections" field
   * (every library section as a layout) on a content type.
   */
  async installSections(actorId?: number, options: { contentTypeId?: number; field?: string } = {}) {
    let target: { id: number; name: string; schema: any[] } | null = null;
    const field = (options.field ?? 'sections').trim();
    if (options.contentTypeId != null) {
      const ct = await this.prisma.contentType.findUnique({ where: { id: options.contentTypeId }, select: { id: true, name: true, schema: true } });
      if (!ct) throw new NotFoundException(`Content type #${options.contentTypeId} not found`);
      if (!/^[a-z_][a-z0-9_]*$/.test(field)) throw new BadRequestException('The field name must be lowercase letters, digits or underscores');
      const schema = Array.isArray(ct.schema) ? (ct.schema as any[]) : [];
      if (schema.some((f) => f?.name === field)) {
        throw new ConflictException(`"${ct.name}" already has a field named "${field}". Pick another name.`);
      }
      target = { id: ct.id, name: ct.name, schema };
    }
    const result = await this.createSectionComponents();
    if (target) {
      await this.contentTypes.update(target.id, { schema: [...target.schema, sectionsField(field)] } as any, actorId);
    }
    return { ...result, contentType: target ? { id: target.id, name: target.name, field } : null };
  }

  private get(id: string): StarterTemplate {
    const template = STARTER_TEMPLATES.find((t) => t.id === id);
    if (!template) throw new NotFoundException(`No template "${id}"`);
    return template;
  }
}
