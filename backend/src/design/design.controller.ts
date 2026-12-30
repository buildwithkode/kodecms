import { Body, Controller, Get, Header, Post, Put, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Access } from '../auth/decorators/access.decorator';
import { AuditService } from '../audit/audit.service';
import { DesignSettingsService } from './design-settings';
import { env } from '../config/env';

/** Public: the website's design tokens. */
@ApiTags('Site design')
@SkipThrottle()
@Controller('design')
export class DesignPublicController {
  constructor(private readonly settings: DesignSettingsService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'Logo, colours, fonts, corners, button, header and footer settings for the website' })
  config() {
    return this.settings.publicConfig();
  }

  /** `<link rel="stylesheet" href="…/api/design/tokens.css">`: the colours, fonts and corners as CSS variables. */
  @Get('tokens.css')
  @Header('Content-Type', 'text/css; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'The design as CSS custom properties (--np-color-primary, --np-font-body, --np-radius…)' })
  async css() {
    const c = await this.settings.publicConfig();
    return (c.googleFontsUrl ? `@import url("${c.googleFontsUrl}");\n` : '') + c.css;
  }
}

/** Admin: the Site design page. */
@ApiTags('Site design')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('design')
export class DesignAdminController {
  constructor(
    private readonly settings: DesignSettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get('settings')
  @Access('design', 'view')
  @ApiOperation({ summary: 'The site design settings, plus the links a website uses' })
  async get() {
    const base = `${(env.APP_URL ?? '').replace(/\/+$/, '')}/api/design`;
    return { ...(await this.settings.get()), links: { json: base, css: `${base}/tokens.css` } };
  }

  @Put('settings')
  @Access('design', 'edit')
  @ApiOperation({ summary: 'Change the site design (send only what changes)' })
  async update(@Body() body: Record<string, unknown>, @Request() req: any) {
    const saved = await this.settings.update(body);
    await this.audit.log({ id: req.user.id, email: req.user.email, ip: req.ip }, 'updated', 'settings', 'design', { keys: Object.keys(body ?? {}) });
    return saved;
  }

  @Post('reset')
  @Access('design', 'edit')
  @ApiOperation({ summary: 'Put every design setting back to its default' })
  async reset(@Request() req: any) {
    const saved = await this.settings.replace({});
    await this.audit.log({ id: req.user.id, email: req.user.email, ip: req.ip }, 'updated', 'settings', 'design', { reset: true });
    return saved;
  }
}
