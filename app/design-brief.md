# Eshki — design brief

**Design read:** Discerning home cooks and gift-givers in Türkiye; the register of a high-jewelry maison: quiet, rich, ceremonial. A jar of pomegranate molasses presented the way Cartier presents a ring.

**Concept spine:** "Mücevher kutusu" (the jewel case). Pomegranate arils are treated as rubies, concentration is the carat logic (14 kg of pomegranate for 1 kg of Eshki), and the hand-made pomegranate bottle is the jewel. Every section opens like a red case lined with a double gold filet.

**Delivery tier:** cinema.

**Locked palette** (user brand override: exact colors sampled from eshki.com.tr and the Eshki logo; user asked to keep the palette fixed):
- Kuyu `#4B0004` page ground (deepest oxblood of the old site)
- Bordo `#5D020F` surfaces (old header/menu burgundy)
- Nar `#8C0A0F` crimson (active state of the old menu, logo red)
- Kına `#863B2B` rust (old site secondary)
- Kum `#DCD3B7` sand, muted text
- Krem `#FFF7EC` ink
- Altın `#EFCB2C` the single accent (gold ellipse of the logo); hairlines, CTAs, emphasis only.
One theme: dark oxblood everywhere.

**Locked type:** Display `Bodoni Moda` (didone; justification: the user named LV, Hermès, Balmain and Cartier, and a high-contrast didone is the print language of jewelry maisons; italic echoes the script "Eshki" of the original logo). Body/utility `Jost` (geometric, Futura lineage used for maison navigation caps).

**Animation mode: animated-website** (user picked Animated at intake)

**Journey shape:** single-shot. One continuous 15 s film generated once, then cut into four consecutive chapter clips so the engine's route nav and chapter copy map to the film's moments. Seams are consecutive frames of one take, so there is no handoff drift.

**Journey:**
1. Nar (h1) — a whole pomegranate emerges from darkness on oxblood velvet. "Narın en doğal hali". CTA: Koleksiyonu gör.
2. Tane — the fruit opens, arils glint like rubies. "Her tane bir yakut". Tag: 14 kg nar, 1 kg Eshki.
3. Ateşsiz — juice pools and thickens into near-black ruby syrup. "Ateş görmeden koyulaşır". Tags: Katkısız, Koruyucusuz.
4. Mühür — the syrup resolves into the pomegranate bottle in an open burgundy jewel case. "Mühürlü, el yapımı şişede". CTA: Koleksiyonu gör.
The journey enacts the spine: fruit becomes gem becomes jewel.

**World grammar:** oxblood velvet darkness, soft key from upper left, thin gold rim light, subject centered, empty dark negative space both sides, locked exposure.

**Mobile framing:** subject center-safe; object-position center; 720p mobile encodes.

**Delivery budget:** ≤32 MiB desktop clips total, ≤16 MiB mobile.

**Section plan (layout family each):**
1. Journey (scroll-scrub film)
2. Ölçü — interactive data statement over a full-bleed plate (size picker, count-up figure, pomegranate glyph grid)
3. Koleksiyon — split product stage (Nar Şişe, bottle scales with size) + wide stage with spotlight hotspots (Klasik Şişe)
4. Atölye — sticky media + numbered real process list (6 steps, true sequence)
5. Sofra — edge-to-edge image column + two-column hairline list
6. Hediye — full-bleed image with bottom-left copy
7. Hikâye — large statement + definition list + framed macro
8. Sipariş ve teslimat — rules list with icons + contact block
Footer. Eyebrows: none.

**Asset plan:** storyboard, film (4 chapter clips + exact-frame posters), jewel-case hero still, neck macro, arils plate, orchard, artisan hands, food still, two shop packshots, wide classic-bottle stage, generated gold line icon set (6), wordmark favicon set, OG card.

**CTA inventory (each its own component):**
- Koleksiyonu gör: text + gold hairline that lengthens (`.es-cta-line`)
- Sepete ekle: engraved gold bar with left-to-right gold fill (`.es-add`)
- Sepet (header): caps label + gold ring counter that bumps (`.es-bag`)
- Siparişi tamamla / Siparişi gönder: solid gold slab (`.es-checkout`)
- Nar Şişe'yi seç: serif italic link with arrow (`.es-cta-serif`)
- Trendyol mağazası: hairline box with diagonal arrow (`.es-ext`)

**Corner language:** sharp everywhere; circles only for counters.
