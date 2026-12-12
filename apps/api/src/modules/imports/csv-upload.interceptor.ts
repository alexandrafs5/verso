import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { ErrorCode, IMPORT_MAX_FILE_BYTES } from '@verso/shared';
import type { Request, Response } from 'express';
import multer, { MulterError } from 'multer';
import { ApiException } from '../../common/api-exception.js';

/**
 * Reads one multipart file from the field `file` into memory, at most 5 MB. A request that is not
 * multipart passes through with no `req.file`; the service answers 400 for it.
 */
@Injectable()
export class CsvUploadInterceptor implements NestInterceptor {
  private readonly receive = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: IMPORT_MAX_FILE_BYTES, files: 1, fields: 0, parts: 2 },
  }).single('file');

  async intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    await new Promise<void>((resolve, reject) => {
      this.receive(http.getRequest<Request>(), http.getResponse<Response>(), (error: unknown) => {
        if (!error) return resolve();
        if (error instanceof MulterError && error.code === 'LIMIT_FILE_SIZE') {
          return reject(
            new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.IMPORT_FILE_TOO_LARGE),
          );
        }
        reject(
          new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.IMPORT_FILE_INVALID,
            error instanceof Error ? error.message : 'The upload could not be read.',
          ),
        );
      });
    });
    return next.handle();
  }
}
