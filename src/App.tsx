import { useEffect, useState } from 'react';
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
import { useStickyHeight } from './useStickyHeight';

type Mode = 'shelf' | 'office';

export function App() {
  const header = useStickyHeight('--topbar-height');
  const { state, run, reset, toast } = useLedger();
  const [mode, setMode] = useState<Mode>('shelf');
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<ShopTab>('home');
  const [singleOpen, setSingleOpen] = useState<string | null>(null);
  const [shopperId, setShopperId] = useState<string | null>(null);
  const shopper = shopperId ? state.customers[shopperId] : undefined;
  useEffect(() => {
    document.title = mode === 'office' ? 'Back office | Depot OS' : TAB_TITLES[tab];
  }, [mode, tab]);
  const go = (t: ShopTab) => {
    setTab(t);
    setSingleOpen(null);
    if (typeof window !== 'undefined') window.scrollTo?.(0, 0);
  };
  return (
    <>
      <header ref={header} className="topbar">
        <div className="wrap">
          <span className="brand">
            <b>
              DEPOT<span>OS</span>
            </b>
            <small>for Card Depot 412</small>
          </span>
          <div className="modes" role="group" aria-label="View">
            <button aria-pressed={mode === 'shelf'} onClick={() => setMode('shelf')}>
              The Shelf
            </button>
            <button aria-pressed={mode === 'office'} onClick={() => setMode('office')}>
              Back office
            </button>
          </div>
        </div>
      </header>
      <div className="demo-banner">
        <div className="wrap">Demo shop with sample stock. Checkout runs on North in test mode, so nothing is charged.</div>
      </div>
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
      {mode === 'office' && <BackOffice s={state} run={run} reset={reset} />}
      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
