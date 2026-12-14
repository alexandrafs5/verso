import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import {
  type FollowListResponse,
  type ProfileHeader,
  type ProfileHighlightsResponse,
  type ProfileLibraryQuery,
  profileLibraryQuerySchema,
  type ProfileLibraryResponse,
  type ProfileListQuery,
  profileListQuerySchema,
  type ProfileReviewsResponse,
  usernameParamSchema,
} from '@verso/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, OptionalSessionGuard, type AuthUser } from '../auth/index.js';
import { ProfilesService } from './profiles.service.js';

/** HTTP and validation only. Open to visitors; the service decides what they may see. */
@Controller('v1/users/:username')
@UseGuards(OptionalSessionGuard)
export class ProfilesController {
  constructor(@Inject(ProfilesService) private readonly profiles: ProfilesService) {}

  @Get()
  header(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
  ): Promise<ProfileHeader> {
    return this.profiles.header(user?.id ?? null, username);
  }

  @Get('followers')
  followers(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
    @Query(new ZodValidationPipe(profileListQuerySchema)) query: ProfileListQuery,
  ): Promise<FollowListResponse> {
    return this.profiles.followers(user?.id ?? null, username, query);
  }

  @Get('following')
  following(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
    @Query(new ZodValidationPipe(profileListQuerySchema)) query: ProfileListQuery,
  ): Promise<FollowListResponse> {
    return this.profiles.following(user?.id ?? null, username, query);
  }

  @Get('library')
  library(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
    @Query(new ZodValidationPipe(profileLibraryQuerySchema)) query: ProfileLibraryQuery,
  ): Promise<ProfileLibraryResponse> {
    return this.profiles.library(user?.id ?? null, username, query);
  }

  @Get('reviews')
  reviews(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
    @Query(new ZodValidationPipe(profileListQuerySchema)) query: ProfileListQuery,
  ): Promise<ProfileReviewsResponse> {
    return this.profiles.reviews(user?.id ?? null, username, query);
  }

  @Get('highlights')
  highlights(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
    @Query(new ZodValidationPipe(profileListQuerySchema)) query: ProfileListQuery,
  ): Promise<ProfileHighlightsResponse> {
    return this.profiles.highlights(user?.id ?? null, username, query);
  }
}
