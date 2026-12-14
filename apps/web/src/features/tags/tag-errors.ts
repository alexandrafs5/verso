import { TAG_NAME_MAX, tagNameSchema } from '@verso/shared';

export type TagNameError = 'nameRequired' | 'nameTooLong' | 'nameTaken';

/** The rule a typed name breaks, or null. */
export function tagNameError(name: string): TagNameError | null {
  const result = tagNameSchema.safeParse(name);
  if (result.success) return null;
  return name.trim().length > TAG_NAME_MAX ? 'nameTooLong' : 'nameRequired';
}
