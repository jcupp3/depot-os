import { useCallback, useEffect, useRef, useState } from 'react';
import { routeHash, type Route, type Section } from './navigation';
import './guided-tour.css';

const preferenceKey = 'depot-guided-tour-seen';
type TourPosition = 'invitation' | number | null;

const stops = [
  { section: 'today', title: 'Start with Today', text: 'See today’s sales, what the shop kept, and the cost of stock on hand.', target: '.office-main .kpis' },
  { section: 'shows', title: 'Plan a Whatnot show', text: 'Use Plan a show to set aside stock. Held boxes come off the shelf until the show is settled.', target: '.office-main .page-head button' },
  { section: 'today', title: 'Ask Depot a question', text: 'Choose a suggested question or type your own. The answer comes from the shop’s numbers.', target: '#ask-depot-q' },
  { section: 'assist', title: 'Review an assistant request', text: 'Read what the assistant wants to do. When a request is waiting, staff choose Approve or Decline.', target: '.office-main .ask-row button.primary', fallback: '.office-main > section:first-of-type' },
] satisfies { section: Section; title: string; text: string; target: string; fallback?: string }[];

function initialPosition(): TourPosition {
  try {
    return localStorage.getItem(preferenceKey) === '1' ? null : 'invitation';
  } catch {
    return 'invitation';
  }
}

function rememberVisit() {
  try {
    localStorage.setItem(preferenceKey, '1');
  } catch {
    // The current visit still remembers the choice in component state.
  }
}

export function useGuidedTour(route: Route, navigate: (next: Route) => void) {
  const [position, setPosition] = useState<TourPosition>(initialPosition);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);
  const stop = typeof position === 'number' ? stops[position] : undefined;
  if (stop && routeHash(route) !== routeHash({ mode: 'office', nav: { section: stop.section } })) {
    // Following another link ends the tour without moving focus away from that link.
    setPosition(null);
  }

  const dismiss = useCallback((focusLauncher: boolean) => {
    restoreFocus.current = focusLauncher;
    rememberVisit();
    setPosition(null);
  }, []);

  function visit(index: number) {
    rememberVisit();
    navigate({ mode: 'office', nav: { section: stops[index].section } });
    setPosition(index);
  }

  useEffect(() => {
    if (position === null) {
      if (restoreFocus.current) launcher.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
      return;
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss(!!panel.current?.contains(document.activeElement));
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [dismiss, position]);

  useEffect(() => {
    if (!stop) return;
    heading.current?.focus({ preventScroll: true });
    const { target: selector, fallback } = stop;
    let target: HTMLElement | null = null;
    function reveal() {
      target = document.querySelector<HTMLElement>(selector);
      if (!target && fallback) target = document.querySelector<HTMLElement>(fallback);
      if (!target) return false;
      target.setAttribute('data-guided-tour-target', '');
      target.scrollIntoView({ block: 'center', behavior: 'instant' });
      return true;
    }
    // The office may still be loading when the hash changes.
    let observer: MutationObserver | undefined;
    if (!reveal() && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => {
        if (reveal()) observer?.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      observer?.disconnect();
      target?.removeAttribute('data-guided-tour-target');
    };
  }, [stop]);

  return {
    launcher: position === null && (
      <button type="button" className="tour-replay" ref={launcher} onClick={() => visit(0)}>Shop tour</button>
    ),
    panel: position === 'invitation' ? (
      <section ref={panel} className="tour-invitation" aria-labelledby="tour-invitation-title">
        <div className="wrap">
          <h2 id="tour-invitation-title">Tour the back office?</h2>
          <div className="tour-actions">
            <button type="button" className="btn primary" onClick={() => visit(0)}>Start tour</button>
            <button type="button" className="btn" onClick={() => dismiss(true)}>Skip tour</button>
          </div>
        </div>
      </section>
    ) : stop && typeof position === 'number' ? (
      <section ref={panel} className="tour-guide" aria-labelledby="tour-stop-title">
        <span id="tour-progress" className="small muted">Shop tour · {position + 1} of {stops.length}</span>
        <h2 tabIndex={-1} ref={heading} id="tour-stop-title" aria-describedby="tour-progress tour-description">{stop.title}</h2>
        <p id="tour-description">{stop.text}</p>
        <div className="tour-actions">
          {position + 1 === stops.length ? (
            <button type="button" className="btn primary" onClick={() => dismiss(true)}>Finish tour</button>
          ) : (
            <button type="button" className="btn primary" onClick={() => visit(position + 1)}>Next</button>
          )}
          <button type="button" className="btn" onClick={() => dismiss(true)}>Close tour</button>
        </div>
      </section>
    ) : null,
  };
}
