import { useCallback, useEffect, useRef, useState } from 'react';

type Selection<T> = { id: number; file: string } & (
  | { status: 'reading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; error: string }
);

/** UI file selection only: an older read or button cannot act on a replacement. */
export function useReportFile<T>() {
  const version = useRef(0);
  const [selection, setSelection] = useState<Selection<T> | null>(null);
  useEffect(() => () => { ++version.current; }, []);
  const clear = useCallback(() => {
    ++version.current;
    setSelection(null);
  }, []);
  const read = async (file: File, parse: (text: string, name: string) => T) => {
    const id = ++version.current;
    setSelection({ id, file: file.name, status: 'reading' });
    try {
      const text = await file.text();
      if (id !== version.current) return;
      setSelection({ id, file: file.name, status: 'ready', value: parse(text, file.name) });
    } catch (error) {
      if (id === version.current) setSelection({ id, file: file.name, status: 'error', error: error instanceof Error ? error.message : String(error) });
    }
  };
  const sample = (file: string, build: () => T) => {
    const id = ++version.current;
    try {
      setSelection({ id, file, status: 'ready', value: build() });
    } catch (error) {
      setSelection({ id, file, status: 'error', error: error instanceof Error ? error.message : String(error) });
    }
  };
  const pickerRef = useCallback((input: HTMLInputElement | null) => {
    if (!input) return;
    input.addEventListener('cancel', clear);
    return () => input.removeEventListener('cancel', clear);
  }, [clear]);
  return {
    selection, read, sample, clear, pickerRef,
    value: selection?.status === 'ready' ? selection.value : null,
    isCurrent: () => selection?.status === 'ready' && selection.id === version.current,
  };
}
