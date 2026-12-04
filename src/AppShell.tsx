import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react';
import type { BackOffice } from './BackOffice';
import { Shelf } from './Shelf';
import { SinglesCase } from './shop/SinglesCase';
import { Lounge } from './shop/Lounge';
import { Home } from './shop/Home';
import { Events } from './shop/Events';
import type { Drops as DropsScreen } from './shop/Drops';
import type { SellCards as TradeInScreen } from './shop/SellCards';
import { TAB_TITLES, type ShopTab } from './shop/storeInfo';
import { useLedger } from './store';
import { SharedContext, useShared } from './shared';
import { Connecting, StaffSignIn } from './office/SignIn';
import { SiteFooter } from './shop/Polish';
import { CounterNoticeProvider } from './office/CounterNotice';
import { useGuidedTour } from './GuidedTour';
import { useStickyHeight } from './useStickyHeight';

import { parseRoute, routeHash, type Route } from './navigation';

const currentRoute = () => parseRoute(typeof window === 'undefined' ? '' : window.location?.hash ?? '');

interface Screens {
  Drops: ComponentType<ComponentProps<typeof DropsScreen>>;
  Office: ComponentType<ComponentProps<typeof BackOffice>>;
  SellCards: ComponentType<ComponentProps<typeof TradeInScreen>>;
}

export function AppShell({ Office, SellCards, Drops }: Screens) {
  const header = useStickyHeight('--topbar-height');
  const { state, run, reset, toast, setToast } = useLedger();
  const shared = useShared(setToast);
  const live = shared.mode === 'shared';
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
  const tourAvailable = shared.mode === 'demo' || (live && !!shared.me && !!shared.state);
  const tour = useGuidedTour(route, navigate, tourAvailable);
  return (
    <CounterNoticeProvider toast={toast}>
      <header ref={header} className="topbar">
        <div className="wrap">
          <span className="brand">
            <b>
              DEPOT<span>OS</span>
            </b>
            <small>for Card Depot 412</small>
          </span>
          {live && shared.me && (
            <span className="signed-in small">
              {shared.me.name}
              {shared.saving ? ' · saving' : ''}
              <button className="btn small" onClick={() => void shared.signOut()}>
                Sign out
              </button>
            </span>
          )}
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
      {!(live && mode === 'office') && (
      <div className="demo-banner">
        <div className="wrap">Demo shop with sample stock. Checkout runs on North in test mode, so nothing is charged.</div>
      </div>
      )}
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
      {mode === 'office' && !live && shared.mode === 'checking' && <Connecting />}
      {route.mode === 'office' && shared.mode === 'demo' && (
        <Office s={state} run={run} reset={reset} nav={route.nav} onNavigate={(nav) => navigate({ mode: 'office', nav })} />
      )}
      {mode === 'office' && live && !shared.me && <StaffSignIn onSignIn={shared.signIn} />}
      {mode === 'office' && live && shared.me && !shared.state && <Connecting />}
      {route.mode === 'office' && live && shared.me && shared.state && (
        <SharedContext.Provider value={shared}>
          <Office
            s={shared.state}
            run={shared.run}
            reset={() => setToast({ kind: 'error', text: "The shop's ledger can't be reset from the screen." })}
            nav={route.nav}
            onNavigate={(nav) => navigate({ mode: 'office', nav })}
          />
        </SharedContext.Provider>
      )}
    </CounterNoticeProvider>
  );
}
