// Staff photo guide: how to shoot a box on a turntable so it spins on the website, and a place to try the photos.
import { useEffect, useMemo, useState } from 'react';
import { stockOf } from '../ledger/ledger';
import type { LedgerState } from '../ledger/types';
import { BoxSpin, SPIN_FRAMES, frameName } from '../shop/BoxSpin';
import { ViewProps } from '../ui';

const STEPS: [string, string][] = [
  ['Set up once and leave it', 'Turntable on a table against a matte black backdrop (poster board or velvet). Mark the spot for the box and for the tripod with tape so every box is shot the same way.'],
  ['Two soft lights', 'One soft light at the front left and one at the front right, both about 45 degrees from the box and a little above it. No overhead lights, no window light.'],
  ['Same camera, same distance', 'Phone or camera on a tripod, lens at the middle of the box, about 3 feet back. Lock focus and exposure on the first shot so the colors don’t jump.'],
  ['24 shots per box', 'Turn the box 15 degrees between shots, so 24 shots make one full turn. Most turntables have 24 marks; a motorized one with a phone app can take them for you.'],
  ['Name the files by SKU', 'SKU-01.jpg through SKU-24.jpg, in the order you shot them. Example below.'],
  ['Trim and size', 'Square crop with the box centered, 1200 by 1200 pixels, JPG or WebP under about 200 KB each. Same crop on all 24.'],
  ['Add them to the item', 'Once Depot OS is live, each item gets a Spin photos box for these 24 files. The site shows the first photo right away and loads the rest when a shopper scrolls to it. For now, try them below.'],
];

export function PhotoGuide({ s }: ViewProps) {
  const sealed = useMemo(() => sealedInStock(s), [s]);
  const [pid, setPid] = useState(sealed[0]?.id ?? '');
  const [frames, setFrames] = useState<string[]>([]);
  const p = s.products[pid];
  useEffect(() => () => frames.forEach((u) => URL.revokeObjectURL(u)), [frames]);

  const pick = (files: FileList | null) => {
    if (!files) return;
    const list = [...files].filter((f) => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    setFrames(list.map((f) => URL.createObjectURL(f)));
  };

  return (
    <>
      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Photographing boxes for the spin viewer</h2>
        <p className="small muted">About 3 minutes a box once the setup is in place. Shoot boxes the day they come in, before they go on the shelf.</p>
        <ol className="guide">
          {STEPS.map(([h, body]) => (
            <li key={h}>
              <b>{h}</b>
              <span>{body}</span>
            </li>
          ))}
        </ol>
        {p && (
          <p className="small">
            Files for <b>{p.name}</b>: <code>{frameName(p.sku, 0)}</code>, <code>{frameName(p.sku, 1)}</code> … <code>{frameName(p.sku, SPIN_FRAMES - 1)}</code>
          </p>
        )}
        <p className="small muted">Shopping list: a 12-inch turntable with 15-degree marks, black backdrop, two softbox or LED panel lights, a phone tripod.</p>
      </section>

      <section className="panel stack" style={{ gap: 10 }}>
        <h2>Try your photos</h2>
        <p className="small muted">Pick a box and choose its 24 photos to see the spin. Demo only: the photos stay on this screen and aren't uploaded anywhere.</p>
        {sealed.length === 0 ? (
          <p className="muted">No sealed boxes in stock to try with.</p>
        ) : (
          <>
            <div className="fields">
              <label className="field">
                Box
                <select
                  value={pid}
                  onChange={(e) => {
                    setPid(e.target.value);
                    setFrames([]);
                  }}
                >
                  {sealed.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Spin photos
                <input type="file" accept="image/*" multiple onChange={(e) => pick(e.target.files)} />
              </label>
            </div>
            {p && <BoxSpin key={`${pid}-${frames.length}`} p={p} frames={frames.length ? frames : undefined} size={260} />}
            <p className="small muted">
              {frames.length
                ? `${frames.length} photos loaded${frames.length !== SPIN_FRAMES ? `; a full turn is ${SPIN_FRAMES}` : ''}.`
                : 'No photos yet, so this is the drawn box the site shows until real photos are added.'}
            </p>
          </>
        )}
      </section>
    </>
  );
}

function sealedInStock(s: LedgerState) {
  return Object.values(s.products)
    .filter((p) => p.kind === 'sealed' && !p.ticketFor && p.active && !p.contains && p.category !== 'Supplies' && stockOf(s, p.id).available > 0)
    .sort((a, b) => b.shelfPriceCents - a.shelfPriceCents);
}
