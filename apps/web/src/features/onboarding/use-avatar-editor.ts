'use client';

import type { Me } from '@verso/shared';
import { useState } from 'react';
import { useRestoreFocus } from '@/features/auth/use-restore-focus';
import { useUpdateMe } from '@/features/me/use-me';
import { INITIAL_CROP, type Crop, isAllowedImageType } from './avatar-geometry';
import { AvatarImageError, encodeAvatar, loadImage } from './avatar-image';
import { uploadAvatar } from './upload-avatar';

export type AvatarErrorKey =
  'wrongType' | 'unreadable' | 'encode' | 'tooLarge' | 'upload' | 'remove';

/**
 * Pick a photo, crop it to a circle, compress to WebP in the browser, upload through a signed
 * url, then save the path. A failure keeps the previous photo. Used by onboarding step 2 and
 * Settings → Profile.
 */
export function useAvatarEditor(me: Me) {
  const updateMe = useUpdateMe();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>(INITIAL_CROP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AvatarErrorKey | null>(null);

  // Controls are disabled while uploading; this puts focus back where it was afterwards.
  useRestoreFocus(busy);

  async function choose(file: File) {
    setError(null);
    if (!isAllowedImageType(file.type)) {
      setError('wrongType');
      return;
    }
    try {
      setImage(await loadImage(file));
      setCrop(INITIAL_CROP);
    } catch {
      setError('unreadable');
    }
  }

  /** Drops the chosen picture, keeping the saved one. */
  function cancel() {
    setImage(null);
    setError(null);
  }

  /** True when the chosen picture was saved. */
  async function save(): Promise<boolean> {
    if (!image) return false;
    setError(null);
    setBusy(true);
    try {
      const blob = await encodeAvatar(image, crop);
      const path = await uploadAvatar(blob);
      await updateMe.mutateAsync({ avatarPath: path });
      setImage(null);
      return true;
    } catch (failure) {
      setError(failure instanceof AvatarImageError ? failure.kind : 'upload');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function remove(): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      await updateMe.mutateAsync({ removeAvatar: true });
      return true;
    } catch {
      setError('remove');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { me, image, crop, setCrop, busy, error, choose, cancel, save, remove };
}
