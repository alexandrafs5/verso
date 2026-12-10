import { Module } from '@nestjs/common';
import { VisibilityResolver } from './domain/visibility-resolver.js';

@Module({
  providers: [VisibilityResolver],
  exports: [VisibilityResolver],
})
export class SocialModule {}
