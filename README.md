# Ukur Pakai Tali

**Measure a body with a piece of string and a phone photo.**

Live: https://naenalie.github.io/ukur-pakai-tali/ (interface in Bahasa Indonesia)

Many people who order clothes from a tailor do not own a tape measure, and the tailor is not in the room. Ukur Pakai Tali turns the thing everyone does have, a piece of string, into a measurement. You wrap the string around your chest, mark where it meets with a pen, lay it on a table in loose waves next to a bank card, and take one photo. The app finds the string in the photo, follows every curve of it, corrects the camera angle using the card, and reads the length between the free end and the pen mark. Each reading goes onto a measurement card (*kartu ukur*) that can be sent to the tailor as WhatsApp text, a link, or a printout.

Everything runs in the browser. The photo never leaves the phone.

## How to use it

1. Wrap a non-stretch string (shoelace, mattress thread, raffia) around the body part and mark the meeting point with a pen.
2. Lay the string flat on a plain table or floor in loose curves. Strands must not cross or touch.
3. Put a bank card, ID card or A4 sheet next to it and photograph from above.
4. Tap the four corners of the card, then the free end of the string, then the pen mark. Drag any point to correct it; a magnifier shows what is under your finger.
5. Press *Masukkan ke kartu ukur*. Repeat for other measurements, then share the card.

*Coba foto contoh* generates a synthetic photo with a known length and shows how far the reading is from the truth.

## Research notes

### Background

Remote tailoring (ordering a *kebaya*, school uniform or shirt over WhatsApp) depends on the customer sending body measurements. Without a tape measure people guess, use an old garment, or improvise with string and then hold the string against a ruler, which needs a ruler long enough and two hands. A string is also the natural tool for a circumference: it bends around the body the way a tape does. What is missing is a way to read a curved string's length without straightening it against a ruler.

### What already exists, and how this differs

I searched for anything that reads the length of a string or cord from a photo for body measurement, in English, Indonesian, Chinese and Japanese, on the open web, GitHub, app stores, YouTube, Product Hunt, Reddit, Google Scholar and university thesis repositories (*repository skripsi*, e.g. UNP, UMK, Undip, UGM search results).

| Kind of work | Examples found | Why it is different |
|---|---|---|
| Body measurements estimated from a full-body photo | MTailor, TrueToForm, SINTEF sewing app; GitHub projects such as PatternAI and Sloper; review *Inferring Body Measurements from 2D Images* (PMC12193998); several Indonesian theses on photo-based body measurement | Predict measurements from body shape with a learned model. No string; accuracy depends on clothing and pose. Here the body is measured physically and only the reading is done by the camera |
| Photo rulers | Photo Ruler, Partometer, SnapSizing | Measure straight segments between two tapped points. A string lying in curves cannot be measured this way |
| Ring sizers | SizeMyRing, Ring Sizer AI | The string method there is a manual guide (wrap, mark, lay along a printed ruler); the camera only measures a ring or finger |
| Cable length in industry | CableDex (cable on reels), MATLAB answers on the length of a curved object | Controlled lighting or a known background; not for a person at home, no perspective correction from an everyday card |
| String as a health screen | *String Test for Obesity* pilot | The string is folded and compared by hand; no photo reading |
| Upper-arm circumference from photos (MUAC) | PMC5896949 | Regression from the arm's appearance, not from a string |

I found no tool or paper that photographs a measuring string lying in curves on a table and reads its length with perspective correction. The searches are listed so anyone can repeat them; a search can never prove that nothing exists.

### Contribution

1. A measuring method that needs only string, a pen and any ISO/IEC 7810 ID-1 card (85.60 × 53.98 mm) or an A4 sheet.
2. A tracing method for a thin, curved, low-contrast object between two taps, which learns the string and table colours from the photo itself (no pre-trained model, works offline).
3. Sub-pixel card corner refinement, which turned out to matter more than the tracing: a 1.5 px tap error at the card becomes a 5 to 7% length error half a metre away.
4. A synthetic photo generator with ground truth and an evaluation of the whole pipeline on 72 photos.
5. A measurement card with plausibility checks between measurements and a sharable link, so the reading reaches the tailor.

### Method

1. **Plane from the card.** The four tapped corners are moved onto the card's real edges: for each side, brightness profiles are sampled across the edge, the strongest step is located to a fraction of a pixel, a straight line is fitted through those steps (with one round of outlier rejection), and neighbouring lines are intersected. A homography maps the photo onto the table plane in millimetres.
2. **Lighting.** Lightness is flattened by subtracting a 49 × 49 px local mean, so a shadow or lamp fall-off changes string and table together.
3. **String colour.** Around the free-end tap, the pixels least like a ring of surroundings 14 to 24 px away are the string. The pen-mark end only contributes pixels that match this colour.
4. **First trace.** Dijkstra's cheapest path on the 8-connected pixel grid, where a pixel's cost grows steeply with its colour distance from the string (using the minimum over a 3 × 3 block, so blended edges of a thin string stay connected).
5. **Learned second trace.** A Gaussian model of the string is fitted to pixels on the first path (trimmed to its 70% core), a 4-component model of the table to pixels 9 to 20 px beside the path plus a grid over the whole photo. Each pixel gets a probability of being string; this is the *peta keyakinan* (confidence map) shown in the app. The path is searched again with both costs.
6. **Length.** The path is pulled to the probability-weighted centre of the string, cut where it passes closest to each tap (so it does not run past the pen mark and back), lightly smoothed along its length, mapped to the table plane, and summed.

### Evaluation

`npm run evaluate` draws synthetic photos (perspective, wood grain or chequered floor, lighting fall-off, noise, 2 × 2 supersampled edges like a real lens), with taps jittered by up to 1.5 px on the card and 2 px on the string, and compares the reading with the true length.

| Condition | Photos | Mean error | Largest error | Without corner refinement |
|---|---|---|---|---|
| Wood, red string, straight above | 8 | 0.62% | 1.51% | 6.52% |
| Wood, red string, moderate angle | 8 | 1.23% | 2.98% | 5.37% |
| Wood, red string, strong angle | 8 | 0.95% | 2.35% | 7.03% |
| Wood, blue string | 8 | 1.15% | 2.50% | 4.26% |
| Wood, yellow string | 8 | 0.61% | 1.72% | 5.41% |
| Light floor, white string | 8 | 1.28% | 3.21% | 7.64% |
| Light floor, black string | 8 | 0.43% | 1.10% | 6.58% |
| Thin string, 1.8 mm | 8 | 0.82% | 2.55% | 5.30% |
| Heavy noise | 8 | 0.89% | 1.80% | 2.37% |
| **All** | **72** | **0.89%** | 3.21% | 5.61% |
| Crossing string (not supported) | 8 | 8.55% | 18.14% | 8.84% |

67 of 72 readings are within 2%. On a 90 cm chest, 0.89% is about 8 mm, close to what a tape measure gives when held by an untrained person.

Limits: a string that crosses itself is read along the shortest way through the crossing, so the app asks for loose waves. The numbers above are from synthetic photos; real phone photos, string that is not quite flat, and strings that stretch have not yet been tested at this scale.

## Run and test

```
npx serve .          # any static server, then open the printed address
npm test             # unit and accuracy tests (Node 20+)
npm run evaluate     # the table above
```

No build step and no dependencies. Code: `js/homography.js` (plane), `js/refine.js` (card corners), `js/trace.js` (string), `js/demo.js` (synthetic photos), `js/kartu.js` (measurement card), `js/app.js` (page).

## License

MIT
