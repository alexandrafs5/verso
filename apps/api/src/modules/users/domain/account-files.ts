export type StoredObject = { path: string; url: string };

/** Paths of the objects no remaining row points to. */
export function unreferencedPaths(objects: StoredObject[], usedUrls: string[]): string[] {
  const used = new Set(usedUrls);
  return objects.filter((object) => !used.has(object.url)).map((object) => object.path);
}
