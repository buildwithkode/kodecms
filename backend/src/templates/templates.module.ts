import { Module } from '@nestjs/common';
import { ContentTypeModule } from '../content-type/content-type.module';
import { EntriesModule } from '../entries/entries.module';
import { ComponentsModule } from '../components/components.module';
import { TemplatesController } from './templates.controller';
import { TemplatesService } from './templates.service';

@Module({
  imports: [ContentTypeModule, EntriesModule, ComponentsModule],
  controllers: [TemplatesController],
  providers: [TemplatesService],
})
export class TemplatesModule {}
