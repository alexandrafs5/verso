import { Module } from '@nestjs/common';
import { ReadingModule } from '../reading/reading.module.js';
import { SocialModule } from '../social/index.js';
import { AnnotationsRepository } from './annotations.repository.js';
import { AnnotationsService } from './annotations.service.js';

// The library module owns the routes, the ownership check and the row lock (SPEC 32).
@Module({
  imports: [ReadingModule, SocialModule],
  providers: [AnnotationsService, AnnotationsRepository],
  exports: [AnnotationsService],
})
export class AnnotationsModule {}
