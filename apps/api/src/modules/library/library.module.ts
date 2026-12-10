import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AnnotationsModule } from '../annotations/annotations.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ReadingModule } from '../reading/reading.module.js';
import { UsersModule } from '../users/users.module.js';
import { AnnotationsController } from './annotations.controller.js';
import { GoalsController } from './goals.controller.js';
import { GoalsService } from './goals.service.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';
import { LibraryAnnotationsService } from './library-annotations.service.js';
import { LibraryListRepository } from './library-list.repository.js';
import { LibraryListService } from './library-list.service.js';
import { LibraryReadingsService } from './library-readings.service.js';
import { LibrarySessionsService } from './library-sessions.service.js';
import { LibraryController } from './library.controller.js';
import { LibraryRepository } from './library.repository.js';
import { LibraryService } from './library.service.js';
import { ReadingsController } from './readings.controller.js';
import { SessionsController } from './sessions.controller.js';
import { TagsController } from './tags.controller.js';
import { TagsRepository } from './tags.repository.js';
import { TagsService } from './tags.service.js';

@Module({
  imports: [
    AuthModule,
    RateLimitModule,
    CatalogModule,
    ReadingModule,
    UsersModule,
    AnnotationsModule,
  ],
  controllers: [
    HomeController,
    GoalsController,
    LibraryController,
    SessionsController,
    AnnotationsController,
    ReadingsController,
    TagsController,
  ],
  providers: [
    HomeService,
    GoalsService,
    LibraryService,
    LibrarySessionsService,
    LibraryAnnotationsService,
    LibraryReadingsService,
    LibraryRepository,
    LibraryListService,
    LibraryListRepository,
    TagsService,
    TagsRepository,
  ],
  exports: [LibraryService],
})
export class LibraryModule {}
