import { NotFoundView } from '@/components/shell/NotFoundView';

/** An address that matches no route. */
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col justify-center bg-background text-foreground">
      <NotFoundView />
    </main>
  );
}
