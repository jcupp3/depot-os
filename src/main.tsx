import { lazy, StrictMode, Suspense, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from './AppShell';
import type { BackOffice } from './BackOffice';
import type { Drops } from './shop/Drops';
import type { SellCards } from './shop/SellCards';
import './styles.css';

function LoadError({ screen }: { screen: string }) {
  return (
    <main className="wrap stack">
      <p role="alert">{screen} couldn’t load. Reload the page to try again.</p>
      <button className="btn" onClick={() => window.location.reload()}>Reload page</button>
    </main>
  );
}

const LazyOffice = lazy(() =>
  import('./BackOffice')
    .then(({ BackOffice }) => ({ default: BackOffice }))
    .catch(() => ({ default: () => <LoadError screen="The back office" /> })),
);

const LazySellCards = lazy(() =>
  import('./shop/SellCards')
    .then(({ SellCards }) => ({ default: SellCards }))
    .catch(() => ({ default: () => <LoadError screen="Sell to us" /> })),
);

const LazyDrops = lazy(() =>
  import('./shop/Drops')
    .then(({ Drops }) => ({ default: Drops }))
    .catch(() => ({ default: () => <LoadError screen="The Drop Desk" /> })),
);

function DropDesk(props: ComponentProps<typeof Drops>) {
  return (
    <Suspense fallback={<main className="wrap"><p role="status">Loading drops and restocks…</p></main>}>
      <LazyDrops {...props} />
    </Suspense>
  );
}

function TradeIn(props: ComponentProps<typeof SellCards>) {
  return (
    <Suspense fallback={<main className="wrap"><p role="status">Loading Sell to us…</p></main>}>
      <LazySellCards {...props} />
    </Suspense>
  );
}

function Office(props: ComponentProps<typeof BackOffice>) {
  return (
    <Suspense fallback={<main className="wrap"><p role="status">Loading back office…</p></main>}>
      <LazyOffice {...props} />
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppShell Office={Office} SellCards={TradeIn} Drops={DropDesk} />
  </StrictMode>,
);
