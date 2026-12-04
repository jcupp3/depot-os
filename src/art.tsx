// Placeholder product art: drawn boxes, tins, cards and slabs in each set's colors.
// Real photos drop in later through the same component (the photo slot wins when set).

import { useId } from 'react';
import type { Art } from './catalog';

const BAND: Partial<Record<Art['shape'], string>> = {
  'booster-box': 'BOOSTER BOX',
  etb: 'ELITE TRAINER BOX',
  bundle: 'BOOSTER BUNDLE',
  upc: 'ULTRA-PREMIUM COLLECTION',
  hobby: 'HOBBY BOX',
  blaster: 'BLASTER BOX',
  deck: 'STARTER DECK',
  tin: 'MINI TIN',
};

function wrap(text: string, max: number, lines = 2): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    kept[lines - 1] = kept[lines - 1].replace(/.{0,1}$/, '…');
    return kept;
  }
  return out;
}

interface BoxDims {
  w: number;
  h: number;
  d: number;
}

const DIMS: Partial<Record<Art['shape'], BoxDims>> = {
  'booster-box': { w: 150, h: 96, d: 52 },
  etb: { w: 124, h: 124, d: 44 },
  bundle: { w: 120, h: 84, d: 34 },
  upc: { w: 164, h: 112, d: 30 },
  hobby: { w: 136, h: 112, d: 44 },
  blaster: { w: 100, h: 136, d: 36 },
  deck: { w: 92, h: 120, d: 30 },
  case: { w: 168, h: 118, d: 64 },
};

export function ProductArt({ art, size = 160, photo }: { art: Art; size?: number; photo?: string }) {
  const uid = useId().replace(/:/g, '');
  if (photo) {
    return <img src={photo} width={size} height={size} alt="" style={{ objectFit: 'contain' }} />;
  }
  const g = `g${uid}`;
  const sh = `s${uid}`;
  const defs = (
    <defs>
      <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={art.a} />
        <stop offset="1" stopColor={art.b} />
      </linearGradient>
      <linearGradient id={sh} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff" stopOpacity="0" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0.35" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
    </defs>
  );
  const shadow = <ellipse cx="120" cy="222" rx="88" ry="9" fill="#000" opacity="0.18" />;

  if (art.shape === 'single' || art.shape === 'slab') {
    const slab = art.shape === 'slab';
    const cw = slab ? 112 : 128;
    const ch = slab ? 156 : 178;
    const cx = 120 - cw / 2;
    const cy = slab ? 58 : 24;
    return (
      <svg viewBox="0 0 240 240" width={size} height={size} role="img" aria-label={art.label}>
        {defs}
        {shadow}
        {slab && (
          <g>
            <rect x="52" y="8" width="136" height="214" rx="12" fill="#e9eef4" stroke="#b9c3cf" strokeWidth="2" />
            <rect x="60" y="16" width="120" height="34" rx="4" fill="#fff" stroke="#c8102e" strokeWidth="2" />
            <text x="66" y="30" fontSize="9" fontWeight="700" fill="#1a1a1a" fontFamily="var(--font-display)">
              {art.label.slice(0, 18)}
            </text>
            <text x="66" y="43" fontSize="7" fill="#555" fontFamily="var(--font-body)">
              {art.line.slice(0, 26)}
            </text>
            <text x="174" y="40" fontSize="13" fontWeight="800" textAnchor="end" fill="#c8102e" fontFamily="var(--font-display)">
              {(art.grade ?? '').split(' ').pop()}
            </text>
          </g>
        )}
        <rect x={cx} y={cy} width={cw} height={ch} rx="8" fill="#f4d34b" />
        <rect x={cx + 6} y={cy + 6} width={cw - 12} height={ch - 12} rx="5" fill={`url(#${g})`} />
        <circle cx="120" cy={cy + ch * 0.45} r={cw * 0.3} fill="#fff" opacity="0.28" />
        <circle cx="120" cy={cy + ch * 0.45} r={cw * 0.18} fill={art.b} opacity="0.9" />
        <rect x={cx + 6} y={cy + 6} width={cw - 12} height={ch - 12} rx="5" fill={`url(#${sh})`} />
        {!slab && (
          <>
            <text x={cx + 14} y={cy + 24} fontSize="12" fontWeight="800" fill="#fff" fontFamily="var(--font-display)">
              {art.label}
            </text>
            <text x={cx + 14} y={cy + ch - 16} fontSize="8" fill="#fff" opacity="0.9" fontFamily="var(--font-body)">
              {art.line}
            </text>
          </>
        )}
      </svg>
    );
  }

  if (art.shape === 'tin') {
    return (
      <svg viewBox="0 0 240 240" width={size} height={size} role="img" aria-label={art.label}>
        {defs}
        {shadow}
        <rect x="60" y="58" width="120" height="150" rx="18" fill={`url(#${g})`} />
        <rect x="56" y="50" width="128" height="30" rx="12" fill={art.a} />
        <rect x="56" y="50" width="128" height="30" rx="12" fill="#fff" opacity="0.18" />
        <rect x="60" y="58" width="120" height="150" rx="18" fill={`url(#${sh})`} />
        <text x="120" y="122" fontSize="8" textAnchor="middle" letterSpacing="1.5" fill="#fff" opacity="0.9" fontFamily="var(--font-body)">
          {art.line}
        </text>
        {wrap(art.label, 12).map((l, i) => (
          <text key={i} x="120" y={142 + i * 16} fontSize="14" fontWeight="800" textAnchor="middle" fill="#fff" fontFamily="var(--font-display)">
            {l}
          </text>
        ))}
        <text x="120" y="194" fontSize="7" textAnchor="middle" letterSpacing="1.5" fill="#fff" opacity="0.85" fontFamily="var(--font-body)">
          {BAND.tin}
        </text>
      </svg>
    );
  }

  if (art.shape === 'supply') {
    return (
      <svg viewBox="0 0 240 240" width={size} height={size} role="img" aria-label={art.label}>
        {defs}
        {shadow}
        <rect x="74" y="40" width="92" height="170" rx="6" fill={art.a} />
        <rect x="74" y="40" width="92" height="38" rx="6" fill="#1d2633" />
        <circle cx="120" cy="52" r="5" fill="#e9eef4" />
        <rect x="84" y="92" width="72" height="96" rx="4" fill="#fff" opacity="0.65" />
        <text x="120" y="72" fontSize="8" textAnchor="middle" letterSpacing="1.2" fill="#fff" fontFamily="var(--font-body)">
          {art.line}
        </text>
        {wrap(art.label, 10).map((l, i) => (
          <text key={i} x="120" y={134 + i * 14} fontSize="12" fontWeight="800" textAnchor="middle" fill="#1d2633" fontFamily="var(--font-display)">
            {l}
          </text>
        ))}
      </svg>
    );
  }

  // Boxes, drawn in three faces.
  const { w, h, d } = DIMS[art.shape] ?? DIMS['booster-box']!;
  const dx = d * 0.8;
  const dy = d * 0.55;
  const x0 = (240 - w - dx) / 2;
  const y0 = (232 - h - dy) / 2;
  const fx = x0;
  const fy = y0 + dy;
  const isCase = art.shape === 'case';
  const front = isCase ? '#b58d5e' : `url(#${g})`;
  const topFill = isCase ? '#c9a473' : art.a;
  const sideFill = isCase ? '#8f6b42' : art.b;
  const maxChars = Math.floor(w / 9.5);
  const lines = wrap(art.label, maxChars);
  const band = BAND[art.shape];
  return (
    <svg viewBox="0 0 240 240" width={size} height={size} role="img" aria-label={art.label}>
      {defs}
      {shadow}
      <polygon points={`${fx},${fy} ${fx + dx},${y0} ${fx + w + dx},${y0} ${fx + w},${fy}`} fill={topFill} />
      {!isCase && <polygon points={`${fx},${fy} ${fx + dx},${y0} ${fx + w + dx},${y0} ${fx + w},${fy}`} fill="#fff" opacity="0.22" />}
      <polygon points={`${fx + w},${fy} ${fx + w + dx},${y0} ${fx + w + dx},${y0 + h} ${fx + w},${fy + h}`} fill={sideFill} />
      <polygon points={`${fx + w},${fy} ${fx + w + dx},${y0} ${fx + w + dx},${y0 + h} ${fx + w},${fy + h}`} fill="#000" opacity="0.28" />
      <rect x={fx} y={fy} width={w} height={h} fill={front} />
      {isCase ? (
        <>
          <polygon points={`${fx + w * 0.42},${fy} ${fx + w * 0.42 + dx},${y0} ${fx + w * 0.58 + dx},${y0} ${fx + w * 0.58},${fy}`} fill="#d9c49c" opacity="0.9" />
          <rect x={fx + 16} y={fy + 20} width={w - 32} height={h - 40} rx="3" fill="#fbf8f1" />
          <rect x={fx + 16} y={fy + 20} width={w - 32} height="8" fill={art.b} />
          <text x={fx + 24} y={fy + 46} fontSize="8" letterSpacing="1.2" fill="#333" fontFamily="var(--font-body)">
            {art.line}
          </text>
          {wrap(art.label, 18).map((l, i) => (
            <text key={i} x={fx + 24} y={fy + 62 + i * 13} fontSize="11" fontWeight="800" fill="#111" fontFamily="var(--font-display)">
              {l}
            </text>
          ))}
        </>
      ) : (
        <>
          <circle cx={fx + w * 0.78} cy={fy + h * 0.35} r={h * 0.42} fill={art.b} opacity="0.35" />
          <circle cx={fx + w * 0.78} cy={fy + h * 0.35} r={h * 0.22} fill="#fff" opacity="0.25" />
          <rect x={fx} y={fy} width={w} height={h} fill={`url(#${sh})`} />
          {art.shape === 'etb' && <line x1={fx} y1={fy + h * 0.28} x2={fx + w} y2={fy + h * 0.28} stroke="#000" strokeOpacity="0.25" strokeWidth="1.5" />}
          {art.shape === 'upc' && <rect x={fx + 4} y={fy + 4} width={w - 8} height={h - 8} fill="none" stroke="#e6c65c" strokeWidth="2" />}
          {art.shape === 'hobby' && (
            <>
              <rect x={fx} y={fy + h * 0.62} width={w} height="5" fill="#fff" opacity="0.6" />
              <rect x={fx} y={fy + h * 0.62 + 8} width={w} height="2" fill="#fff" opacity="0.4" />
            </>
          )}
          <text x={fx + 10} y={fy + 18} fontSize="7.5" letterSpacing="1.4" fill="#fff" opacity="0.92" fontFamily="var(--font-body)">
            {art.line}
          </text>
          {lines.map((l, i) => (
            <text
              key={i}
              x={fx + 10}
              y={fy + 38 + i * 17}
              fontSize="15"
              fontWeight="800"
              fill="#fff"
              stroke="#000"
              strokeOpacity="0.25"
              strokeWidth="0.6"
              fontFamily="var(--font-display)"
            >
              {l}
            </text>
          ))}
          {band && (
            <>
              <rect x={fx} y={fy + h - 16} width={w} height="16" fill="#000" opacity="0.45" />
              <text x={fx + 10} y={fy + h - 5} fontSize="7" letterSpacing="1.4" fill="#fff" fontFamily="var(--font-body)">
                {band}
              </text>
            </>
          )}
        </>
      )}
    </svg>
  );
}
