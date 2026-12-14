import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { LIBRARY_CHANGED, type LibraryChanged } from '../../common/events/library-changed.js';
import { StatsCache } from './stats-cache.js';

@Injectable()
export class StatsListener {
  constructor(@Inject(StatsCache) private readonly cache: StatsCache) {}

  @OnEvent(LIBRARY_CHANGED)
  onLibraryChanged({ userId }: LibraryChanged): Promise<void> {
    return this.cache.forget(userId);
  }
}
