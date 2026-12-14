import { TagsSettings } from '@/features/tags/TagsSettings';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('tags');

export default function TagsRoute() {
  return <TagsSettings />;
}
