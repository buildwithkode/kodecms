import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { DesignAdminController, DesignPublicController } from './design.controller';
import { DesignSettingsService } from './design-settings';

/** Site design: the website's look as design tokens (the Site design page). */
@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [DesignPublicController, DesignAdminController],
  providers: [DesignSettingsService],
  exports: [DesignSettingsService],
})
export class DesignModule {}
