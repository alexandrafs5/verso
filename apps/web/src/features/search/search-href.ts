export function searchHref(q: string, genre?: string, tab?: 'users'): string {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (genre) params.set('genre', genre);
  if (tab) params.set('tab', tab);
  return `/search?${params.toString()}`;
}
