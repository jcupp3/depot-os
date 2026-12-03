import { lazy, StrictMode, Suspense, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from './AppShell';
import type { BackOffice } from './BackOffice';
import './styles.css';

function OfficeLoadError() {
  return (
    <main className="wrap stack">
      <p role="alert">The back office couldn’t load. Reload the page to try again.</p>
      <button className="btn" onClick={() => window.location.reload()}>Reload page</button>
    </main>
  );
}

const LazyOffice = lazy(() =>
  import('./BackOffice')
    .then(({ BackOffice }) => ({ default: BackOffice }))
    .catch(() => ({ default: OfficeLoadError })),
);

function Office(props: ComponentProps<typeof BackOffice>) {
  return (
    <Suspense fallback={<main className="wrap"><p role="status">Loading back office…</p></main>}>
      <LazyOffice {...props} />
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppShell Office={Office} />
  </StrictMode>,
);
