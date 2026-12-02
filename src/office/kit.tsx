import { useEffect, useRef, type ReactNode } from 'react';

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string, number?][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="group">
      {options.map(([k, label, n]) => (
        <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>
          {label}
          {n ? <span className="count">{n}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ steps, at, onPick }: { steps: string[]; at: number; onPick?: (i: number) => void }) {
  return (
    <ol className="stepper">
      {steps.map((label, i) => (
        <li key={label} className={i < at ? 'done' : i === at ? 'now' : ''}>
          <button type="button" disabled={!onPick} onClick={() => onPick?.(i)}>
            <span className="n">{i < at ? '✓' : i + 1}</span>
            <span>{label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

export function Head({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}


/**
 * Barcode scanners type the code fast and press Enter. This catches a scan anywhere on the page
 * when no text box has focus, so staff can scan without tapping a field first.
 */
export function useWedgeScan(onScan: (code: string) => void, enabled = true) {
  const buf = useRef('');
  const last = useRef(0);
  const cb = useRef(onScan);
  cb.current = onScan;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const t = Date.now();
      if (t - last.current > 60) buf.current = '';
      last.current = t;
      if (e.key === 'Enter') {
        if (buf.current.length >= 6) {
          e.preventDefault();
          cb.current(buf.current);
        }
        buf.current = '';
      } else if (e.key.length === 1) {
        buf.current += e.key;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

/** A scan box: a scanner or a typed code, then Enter. Clears itself and keeps focus for the next scan. */
export function ScanBox({ label, placeholder, onCode, children }: { label: string; placeholder?: string; onCode: (code: string) => void; children?: ReactNode }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <form
      className="scan"
      onSubmit={(e) => {
        e.preventDefault();
        const v = ref.current?.value.trim() ?? '';
        if (v) onCode(v);
        if (ref.current) ref.current.value = '';
        ref.current?.focus();
      }}
    >
      <label className="field">
        {label}
        <span className="scan-row">
          <span className="scan-icon" aria-hidden="true">▥</span>
          <input ref={ref} placeholder={placeholder} autoComplete="off" inputMode="text" enterKeyHint="go" />
          <button className="btn" type="submit">Find</button>
        </span>
      </label>
      {children}
    </form>
  );
}
