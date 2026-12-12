import {
  type CreateManualBookInput,
  type ManualBookCreated,
  manualBookCreatedSchema,
  signedUploadSchema,
} from '@verso/shared';
import { api } from '@/lib/api-client';

export const MANUAL_BOOK_PATH = '/api/v1/books/manual';
export const COVER_UPLOAD_PATH = `${MANUAL_BOOK_PATH}/cover-upload-url`;

/**
 * Asks the API for a signed upload url, sends the file straight to storage, and returns the
 * object path. `createManualBook` then stores it as `coverPath`.
 */
export async function uploadCover(file: File): Promise<string> {
  const signed = await api.post(COVER_UPLOAD_PATH, signedUploadSchema, {
    contentType: file.type,
    size: file.size,
  });

  // Straight to storage, not through lib/api-client: the signed URL points at Supabase, not at our API.
  const response = await fetch(signed.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
  });
  if (!response.ok) throw new Error(`Cover upload failed with status ${response.status}`);
  return signed.path;
}

export function createManualBook(body: CreateManualBookInput): Promise<ManualBookCreated> {
  return api.post(MANUAL_BOOK_PATH, manualBookCreatedSchema, body);
}
