import { useEffect, useRef, useState } from 'react';
import { BackOffice } from './BackOffice';
import { Shelf } from './Shelf';
import { SinglesCase } from './shop/SinglesCase';
import { Lounge } from './shop/Lounge';
import { Home } from './shop/Home';
import { Events } from './shop/Events';
import { Drops } from './shop/Drops';
import { SellCards } from './shop/SellCards';
import { TAB_TITLES, type ShopTab } from './shop/storeInfo';
import { useLedger } from './store';
import { SiteFooter } from './shop/Polish';
import { useGuidedTour } from './GuidedTour';

import { parseRoute, routeHash, type Route } from './navigation';

const currentRoute = () => parseRoute(typeof window === 'undefined' ? '' : window.location?.hash ?? '');

export function App() {
  const { state, run, reset, toast } = useLedger();
  const [route, setRoute] = useState(currentRoute);
  const mode = route.mode;
  const tab = route.mode === 'shelf' ? route.tab : 'home';
  const lastShop = useRef<ShopTab>('home');
  const [openId, setOpenId] = useState<string | null>(null);
  const [singleOpen, setSingleOpen] = useState<string | null>(null);
  const [shopperId, setShopperId] = useState<string | null>(null);
  const shopper = shopperId ? state.customers[shopperId] : undefined;
  useEffect(() => {
    if (mode === 'shelf') lastShop.current = tab;
    document.title = mode === 'office' ? 'Back office | Depot OS' : TAB_TITLES[tab];
  }, [mode, tab]);
  useEffect(() => {
    const readHash = () => {
      setOpenId(null);
      setSingleOpen(null);
      setRoute(currentRoute());
    };
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);
  const navigate = (next: Route) => {
    const hash = routeHash(next);
    if (window.history && window.location.hash !== hash) window.history.pushState(null, '', hash);
    setRoute(next);
    setOpenId(null);
    setSingleOpen(null);
    window.scrollTo?.(0, 0);
  };
  const go = (t: ShopTab) => navigate({ mode: 'shelf', tab: t });
  const tour = useGuidedTour(route, navigate);
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <span className="brand">
            <b>
              DEPOT<span>OS</span>
            </b>
            <small>for Card Depot 412</small>
          </span>
          <div className="modes" role="group" aria-label="View">
            <button aria-pressed={mode === 'shelf'} onClick={() => mode !== 'shelf' && go(lastShop.current)}>
              The Shelf
            </button>
            <button aria-pressed={mode === 'office'} onClick={() => mode !== 'office' && navigate({ mode: 'office', nav: { section: 'today' } })}>
              Back office
            </button>
          </div>
          {tour.launcher}
        </div>
      </header>
      <div className="demo-banner">
        <div className="wrap">Demo shop with sample stock. Checkout runs on North in test mode, so nothing is charged.</div>
      </div>
      {tour.panel}
      {mode === 'shelf' && (
        <nav className="shop-nav" aria-label="The Shelf">
          <div className="wrap">
            {(
              [
                ['home', 'Home'],
                ['sealed', 'Sealed'],
                ['singles', 'Singles & slabs'],
                ['drops', 'Drops'],
                ['sell', 'Sell to us'],
                ['events', 'Events'],
                ['lounge', shopper ? shopper.name : 'Lounge'],
              ] as [ShopTab, string][]
            ).map(([k, label]) => (
              <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}>
                {label}
              </button>
            ))}
          </div>
        </nav>
      )}
      {mode === 'shelf' && tab === 'home' && (
        <Home
          s={state}
          go={go}
          openSealed={(pid) => {
            go('sealed');
            setOpenId(pid);
          }}
          openSingle={(pid) => {
            go('singles');
            setSingleOpen(pid);
          }}
        />
      )}
      {mode === 'shelf' && tab === 'sealed' && <Shelf s={state} run={run} openId={openId} onOpen={setOpenId} />}
      {mode === 'shelf' && tab === 'singles' && <SinglesCase key={singleOpen ?? 'case'} s={state} run={run} shopperId={shopperId} initialOpen={singleOpen} />}
      {mode === 'shelf' && tab === 'drops' && <Drops s={state} run={run} shopperId={shopperId} />}
      {mode === 'shelf' && tab === 'sell' && <SellCards s={state} run={run} shopperId={shopperId} />}
      {mode === 'shelf' && tab === 'events' && <Events s={state} run={run} shopperId={shopperId} />}
      {mode === 'shelf' && tab === 'lounge' && <Lounge s={state} run={run} shopperId={shopperId} setShopper={setShopperId} />}
      {mode === 'shelf' && tab !== 'home' && <SiteFooter go={go} />}
      {route.mode === 'office' && (
        <BackOffice s={state} run={run} reset={reset} nav={route.nav} onNavigate={(nav) => navigate({ mode: 'office', nav })} />
      )}
      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
