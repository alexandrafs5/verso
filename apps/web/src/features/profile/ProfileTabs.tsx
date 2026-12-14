'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HighlightsPanel } from './HighlightsPanel';
import { LibraryPanel } from './LibraryPanel';
import {
  PROFILE_TABS,
  type ProfileTab,
  parseProfileParams,
  profileSearchHref,
} from './profile-params';
import { ReviewsPanel } from './ReviewsPanel';

/** Library, Reviews and Highlights. The URL holds the tab and the library status. */
export function ProfileTabs({ username }: { username: string }) {
  const t = useTranslations('profile');
  const router = useRouter();
  const params = parseProfileParams(new URLSearchParams(useSearchParams().toString()));

  // A tab change replaces the history entry: Back leaves the profile.
  const go = (change: Partial<typeof params>) =>
    router.replace(profileSearchHref(username, { ...params, ...change }), { scroll: false });

  return (
    <Tabs
      value={params.tab}
      onValueChange={(tab) => go({ tab: tab as ProfileTab, status: null })}
      className="mt-10"
    >
      <TabsList aria-label={t('tabsLabel')}>
        {PROFILE_TABS.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {t(`tabs.${tab}`)}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="library">
        {params.tab === 'library' ? (
          <LibraryPanel
            username={username}
            status={params.status}
            onStatusChange={(status) => go({ status })}
          />
        ) : null}
      </TabsContent>
      <TabsContent value="reviews">
        {params.tab === 'reviews' ? <ReviewsPanel username={username} /> : null}
      </TabsContent>
      <TabsContent value="highlights">
        {params.tab === 'highlights' ? <HighlightsPanel username={username} /> : null}
      </TabsContent>
    </Tabs>
  );
}
