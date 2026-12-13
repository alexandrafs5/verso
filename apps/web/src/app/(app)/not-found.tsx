import { NotFoundView } from '@/components/shell/NotFoundView';

/** `notFound()` inside the signed-in app: the shell stays and already provides `<main>`. */
export default function AppNotFound() {
  return <NotFoundView />;
}
