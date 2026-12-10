import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ReadingModule } from '../reading/reading.module.js';
import { UsersModule } from '../users/users.module.js';
import { GoalsController } from './goals.controller.js';
import { GoalsService } from './goals.service.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';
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
  imports: [AuthModule, RateLimitModule, CatalogModule, ReadingModule, UsersModule],
  controllers: [
    HomeController,
    GoalsController,
    LibraryController,
    SessionsController,
    ReadingsController,
    TagsController,
  ],
  providers: [
    HomeService,
    GoalsService,
    LibraryService,
    LibrarySessionsService,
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
