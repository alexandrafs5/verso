import { GoalSettings } from '@/features/goal/GoalSettings';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('goal');

export default function GoalRoute() {
  return <GoalSettings />;
}
