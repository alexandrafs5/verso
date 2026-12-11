import { Body, Controller, HttpCode, HttpStatus, Inject, Put, UseGuards } from '@nestjs/common';
import {
  type FavoritesBody,
  favoritesBodySchema,
  type FavoritesResponse,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { FavoritesService } from './favorites.service.js';

/** HTTP and validation only. The write counts against the `writes` rate limit bucket. */
@Controller('v1/me/favorites')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class FavoritesController {
  constructor(@Inject(FavoritesService) private readonly favorites: FavoritesService) {}

  @Put()
  @HttpCode(HttpStatus.OK)
  replace(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(favoritesBodySchema)) body: FavoritesBody,
  ): Promise<FavoritesResponse> {
    return this.favorites.replace(user, body);
  }
}
