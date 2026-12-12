/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { escapeHtml } from './bliss-constants.js';

// Text in a font of the device: drawn by the browser as an SVG <text>, where
// the builder runs in a browser and nothing else can draw a run. The browser
// is asked where the ink of the run lies before the run is placed, and the
// element is written so that it is drawn exactly as it was measured.

// The font a device text is drawn in: the one the built-in letters are made
// from where the device has it, else the device's own sans-serif.
const DEVICE_TEXT_FAMILY = "'Liberation Sans', sans-serif";

// Pixels per grid unit while measuring. Twenty reads the ink edges as exactly
// as forty or a hundred do, and costs the least.
const MEASURE_SCALE = 20;

// How many answers are kept before the memory starts over.
export const MEASURE_MEMORY_LIMIT = 2000;

const REPLACEMENT_CHARACTER = String.fromCodePoint(0xFFFD);

const xmlCarries = (code) =>
  code === 0x9 || code === 0xA || code === 0xD
  || (code >= 0x20 && code <= 0xD7FF) || (code >= 0xE000 && code <= 0xFFFD) || code >= 0x10000;

/**
 * A text with every character an XML document cannot hold replaced by the
 * replacement character: the controls below the space other than tab, line
 * feed and carriage return, half of a surrogate pair, U+FFFE and U+FFFF.
 */
export const asXmlText = (text) =>
  Array.from(String(text), (character) => (xmlCarries(character.codePointAt(0)) ? character : REPLACEMENT_CHARACTER)).join('');

// The blocks of the scripts written from right to left.
const RIGHT_TO_LEFT_RANGES = [[0x0590, 0x08FF], [0xFB1D, 0xFDFF], [0xFE70, 0xFEFF], [0x10800, 0x10FFF], [0x1E800, 0x1EFFF]];
const LEFT_TO_RIGHT_MARK = 0x200E;
const RIGHT_TO_LEFT_MARK = 0x200F;
const LETTER = /\p{L}/u;

/**
 * The direction a run of text is laid out in: that of its first letter, as a
 * browser decides it for a paragraph. Digits, marks and punctuation decide
 * nothing; the two direction marks do. Left to right where nothing decides.
 *
 * @param {string} text
 * @returns {'ltr' | 'rtl'}
 */
export const textDirection = (text) => {
  for (const character of String(text)) {
    const code = character.codePointAt(0);
    if (code === LEFT_TO_RIGHT_MARK) return 'ltr';
    if (code === RIGHT_TO_LEFT_MARK) return 'rtl';
    if (LETTER.test(character)) {
      return RIGHT_TO_LEFT_RANGES.some(([first, last]) => code >= first && code <= last) ? 'rtl' : 'ltr';
    }
  }
  return 'ltr';
};

const written = (number) => String(parseFloat(Number(number).toFixed(4)));

/**
 * The <text> element of a run in a font of the device.
 *
 * Everything of a page's style that could move its ink after it was measured
 * is set on the element itself, in its `style`, where it holds in every
 * browser engine (several of them do not hold as attributes). The language
 * is always written, empty where there is none: a text without one takes the
 * page's, and a browser chooses its font by it.
 *
 * The length the run was measured to take is not stated (`textLength`). A
 * browser that is told a length scales the text to it, and one engine takes
 * the length the text has from the width of each letter alone while it draws
 * the text with the pairs its font kerns: a kerned run that states its true
 * length is shrunk there a second time, by as much as its kerning. Left to
 * itself, every engine draws the run as long as its canvas measured it.
 *
 * @param {object} run
 * @param {string} run.text - As measured: no line breaks, nothing XML cannot hold.
 * @param {number} run.x - The left end of the run, whatever its direction.
 * @param {number} run.y - The baseline.
 * @param {number} run.size - The em size in grid units.
 * @param {string} run.lang - The language it was measured in, or ''.
 * @param {'ltr' | 'rtl'} run.direction
 * @param {number} run.advance - The measured length of the run, which a
 *   right-to-left run starts at the far end of.
 * @param {string} run.fill - The colour, as it is written into an attribute.
 * @param {number} [run.outline] - A line width to draw the letters with as
 *   well, in the stroke the element inherits; filled only without one.
 * @param {Array<{text: string, x: number}>} [run.letters] - For a run from
 *   left to right whose letters stand a letter spacing apart: each letter as
 *   it is written and where it is written from, from the left end of the
 *   run. The element then holds one `<tspan x>` a letter and no letter
 *   spacing. An engine that is told a letter spacing may also space a mark
 *   written apart from its letter, drop the font's kerning and part a joined
 *   pair, none of which its canvas measures; a letter written at its own
 *   place is drawn there by every engine.
 * @returns {string}
 */
export function deviceTextElement({ text, x, y, size, lang, direction, advance, fill, outline, letters }) {
  // A right-to-left run starts at its right end.
  const start = direction === 'rtl' ? x + advance : x;
  const stroke = outline ? `stroke-width="${outline}"` : 'stroke="none"';
  const language = escapeHtml(asXmlText(lang));
  const style = `font-family:${DEVICE_TEXT_FAMILY};font-size:${written(size)}px;font-style:normal;font-weight:400;font-stretch:100%;`
    + 'font-size-adjust:none;font-kerning:normal;font-variant:normal;font-feature-settings:normal;font-variation-settings:normal;'
    + 'font-optical-sizing:auto;letter-spacing:0;word-spacing:0;text-transform:none;text-indent:0;text-rendering:auto;'
    + `text-anchor:start;dominant-baseline:alphabetic;direction:${direction};unicode-bidi:normal;writing-mode:horizontal-tb;`
    // Not inherited, so only a page rule that names text elements reaches
    // these two, and one that does lifts or lowers the whole run.
    + 'alignment-baseline:baseline;baseline-shift:0;'
    + 'white-space:pre;-webkit-text-security:none;text-emphasis-style:none';
  const held = letters
    ? letters.map((letter) => `<tspan x="${written(x + letter.x)}">${escapeHtml(letter.text)}</tspan>`).join('')
    : escapeHtml(text);
  return `<text x="${written(start)}" y="${written(y)}" fill="${fill}" ${stroke} xml:space="preserve"`
    + ` lang="${language}" xml:lang="${language}" style="${style}">${held}</text>`;
}

// Whether the program running this is a browser that lays out SVG text
// itself, and so draws a <text> in the fonts it measures with. A document
// alone does not say so: a DOM written in JavaScript has one, and may have a
// canvas that draws with other fonts than whatever shows the picture later.
// The layout interface of SVG text is there in a browser's page, shown or
// not, and missing in such a DOM and in a worker.
const laysOutSvgText = () =>
  typeof SVGTextContentElement === 'function'
  && typeof SVGTextContentElement.prototype.getComputedTextLength === 'function';

const hasDocument = () =>
  typeof document === 'object' && document !== null && typeof document.createElement === 'function';

// What was measured, by text, size, language and direction. Kept between
// pictures: one read costs more than building a small picture does.
const memory = new Map();

// How many fonts the page has and how many of them have arrived; '' where
// the page does not say.
const fontsArrived = (fonts) => {
  try {
    let count = 0;
    let loaded = 0;
    for (const face of fonts) {
      count += 1;
      if (face.status === 'loaded') loaded += 1;
    }
    return `${loaded}/${count}`;
  } catch {
    return '';
  }
};

// A page that gets a font after a text was measured in a stand-in for it
// draws the text in the new font: what was measured before is forgotten, so
// the next picture built is measured in the font it is drawn in. A page
// tells of its fonts in events, and one engine never sends the event for
// fonts that finished loading, so the fonts that have arrived are counted
// before each picture as well.
const watchedFontSets = new WeakSet();
let arrivedWhenMeasured = '';
const forgetWhenFontsArrive = () => {
  const fonts = document.fonts;
  if (typeof fonts !== 'object' || fonts === null) return;
  const arrived = fontsArrived(fonts);
  if (arrived !== arrivedWhenMeasured) {
    arrivedWhenMeasured = arrived;
    memory.clear();
  }
  if (watchedFontSets.has(fonts)) return;
  watchedFontSets.add(fonts);
  try {
    for (const event of ['loading', 'loadingdone']) fonts.addEventListener(event, () => memory.clear());
  } catch {
    // A page that cannot be listened to is measured all the same.
  }
};

// The side of the canvas while it is tested, before it is sized for the
// text: reading a canvas costs by its size, and the text is read once too.
const TEST_SIDE = 32;

// A rectangle with known edges, drawn and read back whole. A browser that
// hides, scrambles or refuses the pixels of a canvas fails here, and no ink
// edge read from that canvas is used.
const readsBackExactly = (context, width, height) => {
  const left = 3;
  const top = 5;
  const right = width - 7;
  const bottom = height - 11;
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#000';
  context.fillRect(left, top, right - left, bottom - top);
  const { data } = context.getImageData(0, 0, width, height);
  for (let y = 0, index = 3; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, index += 4) {
      const solid = x >= left && x < right && y >= top && y < bottom;
      if (data[index] !== (solid ? 255 : 0)) return false;
    }
  }
  return true;
};

// The first and the last column of the canvas that hold ink, and how far
// each is covered; null where nothing is drawn.
const inkColumns = (context, width, height) => {
  const { data } = context.getImageData(0, 0, width, height);
  const cover = new Uint8Array(width);
  for (let y = 0, index = 3; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, index += 4) {
      if (data[index] > cover[x]) cover[x] = data[index];
    }
  }
  let first = 0;
  while (first < width && cover[first] === 0) first += 1;
  if (first === width) return null;
  let last = width - 1;
  while (cover[last] === 0) last -= 1;
  return { first, last, cover };
};

// Everything that shapes a text on a canvas, with the values the <text> pins.
// Nothing is measured with a letter spacing: where the letters of a run stand
// a spacing apart, the layout adds it and writes each letter at its place.
const prepareContext = (context, em, direction) => {
  context.font = `${em}px ${DEVICE_TEXT_FAMILY}`;
  context.direction = direction;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fontKerning = 'normal';
  context.fontStretch = 'normal';
  context.fontVariantCaps = 'normal';
  context.letterSpacing = '0px';
  context.wordSpacing = '0px';
  context.textRendering = 'auto';
  context.fillStyle = '#000';
};

const readInk = (text, size, lang, direction) => {
  let canvas;
  let context;
  try {
    canvas = document.createElement('canvas');
    // The canvas is never attached to the page, so the language it chooses a
    // font by is its own, and it is given before the canvas is sized.
    if (lang !== '') canvas.lang = lang;
    context = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    return null;
  }
  if (!context) return null;

  const em = size * MEASURE_SCALE;
  // Sizing a canvas resets its context, so this is done again after it.
  const prepare = () => prepareContext(context, em, direction);

  let advance;
  try {
    prepare();
    advance = context.measureText(text).width / MEASURE_SCALE;
  } catch {
    return null;
  }
  if (!Number.isFinite(advance) || advance < 0) return null;

  // Placed by the font's own width: every engine reports that one rightly.
  const byAdvance = { advance, inkLeft: 0, inkRight: advance, trusted: false };
  try {
    canvas.width = TEST_SIDE;
    canvas.height = TEST_SIDE;
    if (!readsBackExactly(context, TEST_SIDE, TEST_SIDE)) return byAdvance;
    // Air on each side, for ink that reaches past the run's own width; more
    // of it where the ink touches an edge of the canvas.
    let air = 0.5 * em;
    for (let attempt = 0; attempt < 4; attempt += 1, air *= 2) {
      const width = Math.max(16, Math.ceil(advance * MEASURE_SCALE + 2 * air));
      const height = Math.max(16, Math.ceil(1.9 * em));
      const originX = Math.round(air);
      canvas.width = width;
      canvas.height = height;
      prepare();
      context.fillText(text, originX, Math.round(1.3 * em));
      const ink = inkColumns(context, width, height);
      if (ink === null) return { advance, inkLeft: 0, inkRight: advance, trusted: true };
      const { first, last, cover } = ink;
      if (first === 0 || last === width - 1) continue;
      // An edge column covered by a third puts the edge a third into it. The
      // column next to it, inside the ink, says what covered means there.
      const fullLeft = cover[first + 1] || 255;
      const fullRight = cover[last - 1] || 255;
      return {
        advance,
        inkLeft: (first + 1 - Math.min(1, cover[first] / fullLeft) - originX) / MEASURE_SCALE,
        inkRight: (last + Math.min(1, cover[last] / fullRight) - originX) / MEASURE_SCALE,
        trusted: true,
      };
    }
  } catch {
    // A canvas that refuses to be read.
  }
  return byAdvance;
};

/**
 * Where a run of text lies when the device's own font draws it: its length
 * and its ink edges, in grid units from the left end of the run whatever its
 * direction. Found by drawing the run on a canvas that is never shown and
 * reading the pixels back, because what a browser answers when asked for
 * the ink of a text is wrong in some engines.
 *
 * `trusted` is false where the pixels could not be read or could not be
 * believed; the run is then placed by its length, with the font's own air at
 * both ends. Null where there is no canvas to measure on at all.
 *
 * @param {string} text - As it will be written: no line breaks.
 * @param {number} size - The em size in grid units.
 * @param {string} lang - The language the text is written in, or ''.
 * @param {'ltr' | 'rtl'} direction
 * @returns {{advance: number, inkLeft: number, inkRight: number, trusted: boolean} | null}
 */
const measure = (text, size, lang, direction) => {
  const key = JSON.stringify([text, size, lang, direction]);
  if (!memory.has(key)) {
    const answer = readInk(text, size, lang, direction);
    if (answer === null) return null;
    if (memory.size >= MEASURE_MEMORY_LIMIT) memory.clear();
    memory.set(key, answer);
  }
  return memory.get(key);
};

// The canvas lengths are measured on, one for each language: a canvas
// chooses its font by its own language. A length reads no pixel, so the
// canvas is never sized or drawn on and one serves every text.
const lengthContexts = new Map();
const lengthContextFor = (lang) => {
  if (!lengthContexts.has(lang)) {
    let context = null;
    try {
      const canvas = document.createElement('canvas');
      if (lang !== '') canvas.lang = lang;
      context = canvas.getContext('2d') || null;
    } catch {
      // No canvas to measure on.
    }
    if (context === null) return null;
    lengthContexts.set(lang, context);
  }
  return lengthContexts.get(lang);
};

/**
 * How long a text is when the device's own font draws it alone: the font's
 * own width of it, in grid units. No pixel is read, so it costs a small part
 * of what `measure` does, and it says nothing of where the ink lies. Kept
 * and forgotten with what `measure` remembers. Null where there is no canvas
 * to measure on or the answer is no length.
 *
 * @param {string} text - No line breaks, nothing XML cannot hold.
 * @param {number} size - The em size in grid units.
 * @param {string} lang - The language the text is written in, or ''.
 * @param {'ltr' | 'rtl'} direction
 * @returns {number | null}
 */
const lengthOf = (text, size, lang, direction) => {
  const key = JSON.stringify(['length', text, size, lang, direction]);
  if (!memory.has(key)) {
    const context = lengthContextFor(lang);
    if (context === null) return null;
    let length;
    try {
      prepareContext(context, size * MEASURE_SCALE, direction);
      length = context.measureText(text).width / MEASURE_SCALE;
    } catch {
      return null;
    }
    if (!Number.isFinite(length) || length < 0) return null;
    if (memory.size >= MEASURE_MEMORY_LIMIT) memory.clear();
    memory.set(key, length);
  }
  return memory.get(key);
};

/**
 * What measures text in the device's own font, or null where the program
 * running this is not a browser that will draw the <text> it measured.
 *
 * @returns {{lang: string, measure: typeof measure} | null} `lang`: the
 *   language of the page, which a device text is measured and written in.
 */
export function deviceTextMeasurer() {
  if (!laysOutSvgText() || !hasDocument()) return null;
  forgetWhenFontsArrive();
  const lang = document.documentElement?.lang;
  return { lang: typeof lang === 'string' ? lang.trim() : '', measure };
}

/**
 * What a run of text is laid out with where the device's own font draws it,
 * or null where the program running this is not a browser that will.
 *
 * Asked for a run and a size, it answers where the run lies, with the text
 * as it is written into the picture (nothing XML cannot hold), the language
 * of the page and the direction of the run, which are what it was measured
 * in. It answers null for a run it cannot measure.
 *
 * Its `advanceOf` answers how long a part of a run is when drawn alone, at
 * the run's size and in the run's direction (a part is laid out as the run
 * is, whatever its own first letter), or null: what a letter's place inside
 * the run is worked out from.
 *
 * @returns {(((run: string, size: number) => ({text: string, lang: string,
 *   direction: 'ltr' | 'rtl', advance: number, inkLeft: number,
 *   inkRight: number, trusted: boolean} | null))
 *   & {advanceOf: (part: string, size: number, direction: 'ltr' | 'rtl') => (number | null)}) | null}
 */
export function deviceRunMeasurer() {
  const device = deviceTextMeasurer();
  if (device === null) return null;
  const measurer = (run, size) => {
    const text = asXmlText(run);
    const direction = textDirection(text);
    const read = device.measure(text, size, device.lang, direction);
    return read === null ? null : { ...read, text, lang: device.lang, direction };
  };
  measurer.advanceOf = (part, size, direction) => lengthOf(asXmlText(part), size, device.lang, direction);
  return measurer;
}
