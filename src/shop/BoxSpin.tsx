// 360 box spin: drag or swipe through 24 turntable photos of a box.
// With real photos (frames), it shows the photo for the current angle and loads them only once the viewer is on screen.
// Until the shop has photos, it draws the box in 3D in the set's colors, at the same 24 angles.
// Reduced motion stops the automatic preview. Drag and arrow keys still select a frame.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { artFor, type Art } from '../catalog';
import type { Product } from '../ledger';

export const SPIN_FRAMES = 24;
const STEP_PX = 12;

const DIMS: Partial<Record<Art['shape'], [number, number, number]>> = {
  'booster-box': [150, 96, 52],
  etb: [124, 124, 44],
  bundle: [120, 84, 34],
  upc: [164, 112, 30],
  hobby: [136, 112, 44],
  blaster: [100, 136, 36],
  case: [168, 118, 64],
  tin: [110, 80, 40],
};
const BAND: Partial<Record<Art['shape'], string>> = {
  'booster-box': 'BOOSTER BOX',
  etb: 'ELITE TRAINER BOX',
  bundle: 'BOOSTER BUNDLE',
  upc: 'ULTRA-PREMIUM COLLECTION',
  hobby: 'HOBBY BOX',
  blaster: 'BLASTER BOX',
  tin: 'MINI TIN',
  case: 'SEALED CASE',
};

function motionQuery() {
  try {
    return typeof window === 'undefined' ? undefined : window.matchMedia?.('(prefers-reduced-motion: reduce)');
  } catch {
    return undefined;
  }
}
export const prefersReducedMotion = () => !!motionQuery()?.matches;

/** File names staff use for a box's turntable shots: SKU-01.jpg to SKU-24.jpg. */
export const frameName = (sku: string, i: number) => `${sku}-${String(i + 1).padStart(2, '0')}.jpg`;

export function BoxSpin({ p, frames, size = 260, label }: { p: Product; frames?: string[]; size?: number; label?: string }) {
  const art = artFor(p.sku, p.name, p.category);
  const [frame, setFrame] = useState(0);
  const [seen, setSeen] = useState(false);
  const [touched, setTouched] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; f: number } | null>(null);
  const n = frames?.length || SPIN_FRAMES;

  // Load photos and start the one-turn preview only once the viewer is on screen.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!seen || touched) return;
    const motion = motionQuery();
    if (motion?.matches) return;

    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      setFrame(i % n);
      if (i >= n) stop();
    }, 70);
    function onPreferenceChange(event: MediaQueryListEvent) {
      if (event.matches) stop();
    }
    function stop() {
      clearInterval(timer);
      if (motion?.removeEventListener) motion.removeEventListener('change', onPreferenceChange);
      else motion?.removeListener?.(onPreferenceChange);
    }

    if (motion?.addEventListener) motion.addEventListener('change', onPreferenceChange);
    else motion?.addListener?.(onPreferenceChange);
    return stop;
  }, [seen, touched, n]);

  const go = (f: number) => setFrame(((f % n) + n) % n);
  const onDown = (e: PointerEvent) => {
    setTouched(true);
    drag.current = { x: e.clientX, f: frame };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag.current) return;
    go(drag.current.f - Math.round((e.clientX - drag.current.x) / STEP_PX));
  };
  const onUp = () => (drag.current = null);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      setTouched(true);
      go(frame - 1);
      e.preventDefault();
    } else if (e.key === 'ArrowRight') {
      setTouched(true);
      go(frame + 1);
      e.preventDefault();
    }
  };

  return (
    <div className="spin" style={{ '--spin-size': `${size}px` } as CSSProperties}>
      <div
        ref={ref}
        className="spin-stage"
        role="slider"
        tabIndex={0}
        aria-label={`${label ?? p.name}: drag or use the arrow keys to turn the box`}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={frame + 1}
        aria-valuetext={`View ${frame + 1} of ${n}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
      >
        {frames && frames.length > 0 ? (
          seen ? (
            frames.map((src, i) => (
              <img key={src} src={src} alt="" loading="lazy" decoding="async" draggable={false} className="spin-frame" style={{ opacity: i === frame ? 1 : 0 }} />
            ))
          ) : (
            <img src={frames[0]} alt="" loading="lazy" decoding="async" draggable={false} className="spin-frame" />
          )
        ) : (
          <DrawnBox art={art} angle={(frame * 360) / n} size={size} name={p.name} />
        )}
      </div>
      <div className="spin-bar">
        <span className="small muted">{touched ? `View ${frame + 1} of ${n}` : 'Drag to spin'}</span>
        <span className="spin-dots" aria-hidden="true">
          <span style={{ width: `${((frame + 1) / n) * 100}%` }} />
        </span>
      </div>
    </div>
  );
}

/** The box drawn in 3D: six faces in the set's colors, turned to one of the 24 angles. */
function DrawnBox({ art, angle, size, name }: { art: Art; angle: number; size: number; name: string }) {
  const [w0, h0, d0] = DIMS[art.shape] ?? [130, 100, 44];
  const k = (size * 0.62) / Math.max(w0, h0);
  const [w, h, d] = [w0 * k, h0 * k, d0 * k];
  const band = BAND[art.shape] ?? 'SEALED';
  const face = (style: CSSProperties, cls: string, body?: ReactNode) => (
    <div className={`spin-face ${cls}`} style={{ ...style, background: `linear-gradient(135deg, ${art.a}, ${art.b})` }}>
      {body}
    </div>
  );
  const front = (
    <>
      <span className="sf-line">{art.line}</span>
      <span className="sf-label">{art.label}</span>
      <span className="sf-band" style={{ background: art.b, color: art.a }}>
        {band}
      </span>
    </>
  );
  return (
    <div className="spin-scene" style={{ width: size, height: size }} aria-hidden="true" title={name}>
      <div className="spin-box" style={{ width: w, height: h, transform: `rotateX(-14deg) rotateY(${-angle}deg)` }}>
        {face({ width: w, height: h, transform: `translateZ(${d / 2}px)` }, 'front', front)}
        {face({ width: w, height: h, transform: `rotateY(180deg) translateZ(${d / 2}px)` }, 'back', <span className="sf-line">{art.label} · {band}</span>)}
        {face({ width: d, height: h, left: (w - d) / 2, transform: `rotateY(90deg) translateZ(${w / 2}px)` }, 'side', <span className="sf-side">{art.label}</span>)}
        {face({ width: d, height: h, left: (w - d) / 2, transform: `rotateY(-90deg) translateZ(${w / 2}px)` }, 'side', <span className="sf-side">{art.line}</span>)}
        {face({ width: w, height: d, top: (h - d) / 2, transform: `rotateX(90deg) translateZ(${h / 2}px)` }, 'top')}
        {face({ width: w, height: d, top: (h - d) / 2, transform: `rotateX(-90deg) translateZ(${h / 2}px)` }, 'bottom')}
      </div>
      <div className="spin-shadow" style={{ width: w * 1.05 }} />
    </div>
  );
}
