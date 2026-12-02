# Depot OS design bar

Every key screen gets graded against this list at phone (390px) and desktop (1280px) width. Fix what fails, then grade again.
The checks that a test can run live in src/design.test.tsx and run with every build.

1. **Hierarchy:** one H1 per page. The first screen on a phone shows what the shop is and the search. One gold (primary) button per section at most.
2. **Spacing:** sections sit on the same rhythm (.stack gaps, 8px steps). Nothing touches an edge on a phone (16px gutter).
3. **Contrast:** body text and labels at 4.5:1 or better in light and dark. Icons and meters at 3:1. Gold text only on dark bands; gold ink on light surfaces.
4. **One component per job:** .btn, .chip, Pill, the Cal date badge, .panel. No one-off buttons or second date styles in the shop.
5. **No generic "AI look":** no gradient text, no purple glow, no drifting blobs fighting the content, no emoji in the interface. Effects (foil, hand of cards, ticker) stay on product and brand moments, the way real card-shop sites use them.
6. **Real numbers only:** every count, price and seat number comes from the ledger. Empty states say so plainly.
7. **Motion respects people:** everything still reads with reduced motion on and with no script.

## Round 1 (Nov 25), v21
- Fail 3: the eyebrow labels were dark gold ink on the dark page banners (about 3:1) because three eyebrow rules fought each other.
- Fail 3: tile icons in light gold, blue and green on white were 1.8 to 2.5:1.
- Fail 3: the calendar badge's red band dropped to 2.5:1 behind white text in dark mode.
- Fail 1: the home "Coming up" row had a gold Save a seat button on every event card.
- Fail 1: on a phone the hero stacked the hand of cards, the headline, a paragraph, the pickup line, the search and the counts, so the search fell below the first screen.
- Fail 4: the shop used two date styles (date-chip and the new calendar badge).
- Fail 5: gradient shimmer text on the logo, a purple tint on the Lounge banner and three drifting colour blobs behind the hero.

## Fixes
- One eyebrow rule. Gold on dark bands, gold ink on light ones.
- Tile accents moved to tokens with darker light-mode shades and brighter dark-mode shades.
- Calendar band uses a fixed red that holds in both modes. Shows get a blue band, weekly nights a dark band.
- Save a seat is a normal button. Gold stays for the one main action per section.
- Phone hero: copy and search first, a smaller hand under it, the extra paragraph hidden.
- Every shop date uses the Cal badge, including Whatnot shows and weekly nights on the Events page. Bare dates read as calendar days, so a show on the 28th never shows as the 27th.
- Logo is solid white with the gold 412 tag. The Lounge banner lost the purple. The hero keeps one soft gold glow. The holo sheen on the hand is calmer.

## Round 2 (Nov 25), v22
All seven pass on review of the code and the render tests. Not yet checked on a real screen: no browser can be installed in this build space.
