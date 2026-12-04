import { createElement, lazy, StrictMode, Suspense, type FunctionComponent } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from './AppShell';
import './styles.css';

function LoadError({ screen }: { screen: string }) {
  return (
    <main className="wrap stack">
      <p role="alert">{screen} couldn’t load. Reload the page to try again.</p>
      <button className="btn" onClick={() => window.location.reload()}>Reload page</button>
    </main>
  );
}

function deferredScreen<Props extends object>(
  name: string,
  loading: string,
  load: () => Promise<FunctionComponent<Props>>,
) {
  const View = lazy<FunctionComponent<Props>>(async () => {
    try {
      return { default: await load() };
    } catch {
      return { default: () => <LoadError screen={name} /> };
    }
  });
  return function DeferredScreen(props: Props) {
    return (
      <Suspense fallback={<main className="wrap"><p role="status">{loading}</p></main>}>
        {createElement(View, props)}
      </Suspense>
    );
  };
}

const Office = deferredScreen('The back office', 'Loading back office…', async () => (await import('./BackOffice')).BackOffice);
const Drops = deferredScreen('The Drop Desk', 'Loading drops and restocks…', async () => (await import('./shop/Drops')).Drops);
const TradeIn = deferredScreen('Sell to us', 'Loading Sell to us…', async () => (await import('./shop/SellCards')).SellCards);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppShell Office={Office} SellCards={TradeIn} Drops={Drops} />
  </StrictMode>,
);
