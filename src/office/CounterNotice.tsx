import { createContext, useCallback, useContext, useState, type ReactNode, type RefCallback } from 'react';
import { createPortal } from 'react-dom';
import type { Toast } from '../store';

const NoticeOutlet = createContext<RefCallback<HTMLDivElement> | null>(null);

export function CounterNoticeProvider({ toast, children }: { toast: Toast | null; children: ReactNode }) {
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  const attach = useCallback<RefCallback<HTMLDivElement>>((node) => {
    if (!node) return;
    setOutlet(node);
    // A closing terminal must not clear the outlet another terminal has just mounted.
    return () => setOutlet((current) => current === node ? null : current);
  }, []);
  const notice = toast && <div className={`toast ${toast.kind}`} role="status">{toast.text}</div>;
  return (
    <NoticeOutlet.Provider value={attach}>
      {children}
      {outlet && notice ? createPortal(notice, outlet) : notice}
    </NoticeOutlet.Provider>
  );
}

export function CounterNoticeOutlet() {
  const attach = useContext(NoticeOutlet);
  return <div className="counter-notice-outlet" ref={attach} />;
}
