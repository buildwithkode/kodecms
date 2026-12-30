import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Access } from '../auth/decorators/access.decorator';
import { AuditService } from '../audit/audit.service';
import { TemplatesService } from './templates.service';

class ApplyTemplateDto {
  @IsOptional()
  @IsBoolean()
  sampleContent?: boolean;
}

class InstallSectionsDto {
  /** Also add a "Sections" field with every library section to this content type. */
  @IsOptional()
  @IsInt()
  contentTypeId?: number;

  @IsOptional()
  @IsString()
  field?: string;
}

@ApiTags('Templates')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Access('content_model', 'view')
@Controller('templates')
export class TemplatesController {
  constructor(private readonly templates: TemplatesService, private readonly audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: 'Starter templates (admin)' })
  list() {
    return this.templates.list();
  }

  @Get('sections')
  @ApiOperation({ summary: 'The section library: ready-made page sections and whether each is installed' })
  sections() {
    return this.templates.sectionLibrary();
  }

  @Access('content_model', 'edit')
  @Post('sections/install')
  @ApiOperation({ summary: 'Add the section library components, and optionally a Sections field on a content type' })
  async installSections(@Body() dto: InstallSectionsDto, @Request() req: any) {
    const result = await this.templates.installSections(req.user.id, { contentTypeId: dto.contentTypeId, field: dto.field });
    await this.audit.log({ id: req.user.id, email: req.user.email, ip: req.ip }, 'installed', 'component', 'section-library', result);
    return result;
  }

  @Access('content_model', 'edit')
  @Post(':id/apply')
  @ApiOperation({ summary: 'Create a template\'s content types and (by default) its sample entries' })
  async apply(@Param('id') id: string, @Body() dto: ApplyTemplateDto, @Request() req: any) {
    const result = await this.templates.apply(id, req.user.id, { sampleContent: dto.sampleContent });
    await this.audit.log({ id: req.user.id, email: req.user.email, ip: req.ip }, 'installed', 'content_type', id, result);
    return result;
  }
}
