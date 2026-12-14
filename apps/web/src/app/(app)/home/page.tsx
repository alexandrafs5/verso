import { HomeContent } from '@/features/home/HomeContent';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('home');

export default function HomeRoute() {
  return <HomeContent />;
}
