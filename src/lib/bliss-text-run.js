/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { alphabetData, textOnlyLetterShapes, textOnlyKerning } from '../external-font-data/liberation-sans-svg-path-data.js';
import { pathInkBounds, transformPath } from './bliss-path-bounds.js';
import { deviceTextElement } from './bliss-text-measure.js';
import {
  TEXT_EM_SIZE, TEXT_BASELINE, LETTER_OUTLINE_LIFT, LINE_BREAK_PATTERN, descendsBelowTextBaseline,
} from './bliss-constants.js';

// The room between two letters of a text. The same number as the default of
// external-glyph-space, and fixed here: that option spaces X letters, and a
// text must draw the same whatever draws it.
const LETTER_GAP = 0.8;

// The box drawn for a letter nothing can draw, at the built-in size.
const BOX_WIDTH = 2;
const BOX_HEIGHT = 4;

// A text is drawn on one line: a tab or a line break takes the room of a space.
const DRAWN_AS_SPACE = new RegExp(`\\r\\n|\\t|${LINE_BREAK_PATTERN.source}`, 'g');

/**
 * A text as it is drawn where the spaces at its ends do not count: every tab
 * and line break a space, as in the run, and the spaces at both ends taken
 * off. A no-break space is kept: it is how a space that counts is written.
 * Empty for a text that draws nothing.
 */
export const withoutEndSpaces = (text) =>
  String(text).replace(DRAWN_AS_SPACE, ' ').replace(/^ +| +$/g, '');

const segmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

// One letter is what a reader takes for one: a base with its combining marks,
// an emoji joined from several. Without a segmenter, one code point.
const lettersOf = (text) => (segmenter
  ? Array.from(segmenter.segment(text), (part) => part.segment)
  : Array.from(text));

// A no-break space takes the room of a space and draws as one: only where a
// line may break tells the two apart, and a text is drawn on one line.
const NO_BREAK_SPACE = String.fromCharCode(0xA0);

const builtInShape = (letter) => {
  // The data is keyed by the composed letter, so e + combining acute finds é.
  const key = letter === NO_BREAK_SPACE ? 'X ' : `X${letter.normalize('NFC')}`;
  if (Object.hasOwn(alphabetData, key)) return alphabetData[key];
  if (Object.hasOwn(textOnlyLetterShapes, key)) return textOnlyLetterShapes[key];
  return null;
};

const ownValue = (object, key) => (object !== undefined && Object.hasOwn(object, key) ? object[key] : undefined);

// A pair is kerned by the rule its first letter holds for the second. A
// letter's rules for the text-only characters are kept in a table apart.
const pairKerning = (first, second) =>
  ownValue(first.kerningRules, second.char) ?? ownValue(ownValue(textOnlyKerning, first.char), second.char) ?? 0;

// Measured once for each shape: where its ink lies from the letter's own
// origin, at the built-in size. Null for the space.
const shapeInks = new WeakMap();
const inkOfShape = (shape) => {
  if (!shapeInks.has(shape)) {
    const box = pathInkBounds(shape.getPath());
    shapeInks.set(shape, box && { left: box.minX - shape.leftSideBearing, right: box.maxX - shape.leftSideBearing });
  }
  return shapeInks.get(shape);
};

// A letter's outline from its own origin on the baseline, at a scale. Lifted
// by the same hair as an X letter, so the two draw alike.
const shapeOutlines = new WeakMap();
const outlineOfShape = (shape, scale) => {
  if (!shapeOutlines.has(shape)) shapeOutlines.set(shape, new Map());
  const outlines = shapeOutlines.get(shape);
  if (!outlines.has(scale)) {
    outlines.set(scale, transformPath(
      shape.getPath(), scale, -shape.leftSideBearing * scale, -(TEXT_BASELINE + LETTER_OUTLINE_LIFT) * scale,
    ));
  }
  return outlines.get(scale);
};

// What is laid out: one entry for each letter, with the room it takes from
// its own origin (`left` to `right`: its ink, or its whole width where it has
// none) and its advance (`width`).
const builtInItem = (shape, scale) => {
  const ink = inkOfShape(shape);
  const width = shape.width * scale;
  return ink === null
    ? { shape, left: 0, right: width, width }
    : { shape, left: ink.left * scale, right: ink.right * scale, width, piece: { kind: 'path', d: outlineOfShape(shape, scale) } };
};

const drawnItem = ({ path, advance }) => {
  const box = pathInkBounds(path);
  return { left: box ? box.minX : 0, right: box ? box.maxX : advance, width: advance, piece: { kind: 'path', d: path } };
};

const boxItem = (scale) => ({
  left: 0,
  right: BOX_WIDTH * scale,
  width: BOX_WIDTH * scale,
  piece: { kind: 'box', width: BOX_WIDTH * scale, height: BOX_HEIGHT * scale },
});

// Two built-in letters stand as two X letters do: width, gap, less the pair's
// kerning. Next to a box or a drawer's piece the gap is from ink to ink: a
// font's advance and this letter spacing cannot be mixed, ink can.
const place = (items, scale) => {
  let previous = null;
  for (const item of items) {
    if (previous === null) {
      item.x = 0;
    } else if (previous.shape && item.shape) {
      item.x = previous.x + previous.width + (LETTER_GAP - pairKerning(previous.shape, item.shape)) * scale;
    } else {
      item.x = previous.x + previous.right + LETTER_GAP * scale - item.left;
    }
    previous = item;
  }
};

const layoutOf = (items, descends, missing) => ({
  pieces: items.filter((item) => item.piece).map((item) => ({ ...item.piece, x: item.x })),
  advance: items.length === 0 ? 0 : items[items.length - 1].x + items[items.length - 1].width,
  inkLeft: items.length === 0 ? 0 : Math.min(...items.map((item) => item.x + item.left)),
  inkRight: items.length === 0 ? 0 : Math.max(...items.map((item) => item.x + item.right)),
  descends,
  missing,
});

// A run the device's own font draws, as one piece. A space at either end is
// counted by its width, as it is among the built-in letters: the measured ink
// edge lies past it. A run from right to left starts at its right end.
const deviceLayout = (run, size, measured, descends) => {
  const { text = run, advance, lang = '', direction = 'ltr' } = measured;
  const spaceFirst = /^\s/.test(text);
  const spaceLast = /\s$/.test(text);
  const [spaceLeft, spaceRight] = direction === 'rtl' ? [spaceLast, spaceFirst] : [spaceFirst, spaceLast];
  return {
    pieces: [{ kind: 'device', text, x: 0, length: advance, size, lang, direction }],
    advance,
    inkLeft: spaceLeft ? 0 : measured.inkLeft,
    inkRight: spaceRight ? advance : measured.inkRight,
    descends,
    missing: [],
  };
};

/**
 * Lays out one run of text on one line: where each letter is drawn, and with
 * what. Tried in this order: the built-in letter shapes; the app's text
 * drawer for the whole run; the device's own font, measured; then letter by
 * letter, each with its built-in shape, else the drawer's, else an empty box.
 *
 * Everything is in grid units at `size`, along the run from x 0, with the
 * baseline at y 0 and y growing downwards.
 *
 * @param {string} text - The run. A tab or a line break is drawn as a space.
 * @param {number} size - The em size in grid units (`TEXT_EM_SIZE` is the
 *   size of the built-in letters).
 * @param {object} [env]
 * @param {(text: string, size: number) => ({path: string, advance: number} | null)} [env.drawer]
 *   Draws a text in the app's font, or answers null. Its path follows the
 *   conventions above.
 * @param {(text: string, size: number) => ({advance: number, inkLeft: number,
 *   inkRight: number, text?: string, lang?: string, direction?: 'ltr' | 'rtl'} | null)} [env.measurer]
 *   Measures a text as the device's own font draws it: its length and its
 *   ink edges from the left end of the run, with the text as it was measured
 *   where that is not the text asked for. Null where it cannot.
 * @returns {{
 *   pieces: Array<{kind: 'path', d: string, x: number}
 *     | {kind: 'box', x: number, width: number, height: number}
 *     | {kind: 'device', text: string, x: number, length: number, size: number,
 *       lang: string, direction: 'ltr' | 'rtl'}>,
 *   advance: number, inkLeft: number, inkRight: number,
 *   descends: boolean, missing: string[]
 * }} `pieces`: what to draw, each from its own origin at `x`; a box stands on
 *   the baseline. `inkLeft` and `inkRight`: the edges of what is drawn, a
 *   space at either end counted by its width. `descends`: whether a letter
 *   reaches under the baseline, from the built-in data alone (a letter with
 *   no built-in shape counts as descending), so the answer is the same
 *   whatever draws the run. `missing`: the letters drawn as boxes, each once.
 */
export function layoutTextRun(text, size, env = {}) {
  const scale = size / TEXT_EM_SIZE;
  const run = String(text).replace(DRAWN_AS_SPACE, ' ');
  const letters = lettersOf(run);
  const shapes = letters.map(builtInShape);
  const descends = shapes.some((shape) => shape === null || descendsBelowTextBaseline(shape.height));

  // What the drawer answered, kept for the length of this run: a letter that
  // comes twice is asked for once, and a run of one letter is not asked again.
  const answers = new Map();
  const drawerFor = (asked) => {
    if (!answers.has(asked)) answers.set(asked, env.drawer?.(asked, size) ?? null);
    return answers.get(asked);
  };

  if (shapes.includes(null)) {
    const drawn = drawerFor(run);
    if (drawn !== null) {
      const item = { ...drawnItem(drawn), x: 0 };
      return layoutOf([item], descends, []);
    }
    const measured = env.measurer?.(run, size) ?? null;
    if (measured !== null) return deviceLayout(run, size, measured, descends);
  }

  const missing = new Set();
  const items = letters.map((letter, index) => {
    if (shapes[index] !== null) return builtInItem(shapes[index], scale);
    const drawn = drawerFor(letter);
    if (drawn !== null) return drawnItem(drawn);
    missing.add(letter);
    return boxItem(scale);
  });
  place(items, scale);
  return layoutOf(items, descends, [...missing]);
}

// What a drawer answered, where it is a drawing the layout can use: a path
// that can be measured and reaches no number a picture cannot carry, and an
// advance that is a length. Anything else is "cannot draw this text".
const soundDrawing = (answer) => {
  if (answer === null || typeof answer !== 'object') return null;
  const { path, advance } = answer;
  if (typeof path !== 'string' || !Number.isFinite(advance) || advance < 0) return null;
  const box = pathInkBounds(path);
  if (box !== null && !Object.values(box).every(Number.isFinite)) return null;
  return { path, advance };
};

/**
 * A function an app gave to draw text with, made safe to lay a run out with:
 * whatever it does, the answer is a sound drawing or null. A throw counts as
 * null, and so does an answer that is no `{ path, advance }` with a path the
 * layout can measure and an advance that is a length.
 *
 * Every answer is remembered by its text and size for as long as the wrap is
 * kept, so one that is kept for one build asks the function once for a text
 * however many passes of the build lay it out.
 *
 * @param {(text: string, size: number) => unknown} drawer
 * @returns {(text: string, size: number) => ({path: string, advance: number} | null)}
 */
export function guardedTextDrawer(drawer) {
  const answersBySize = new Map();
  return (text, size) => {
    if (!answersBySize.has(size)) answersBySize.set(size, new Map());
    const answers = answersBySize.get(size);
    if (!answers.has(text)) {
      let drawing = null;
      try {
        drawing = soundDrawing(drawer(text, size));
      } catch {
        // A function that fails, or a path that cannot be read, draws nothing.
      }
      answers.set(text, drawing);
    }
    return answers.get(text);
  };
}

/**
 * The path data of a laid-out run, with the run's origin at `left` and its
 * baseline at `baseline`: `letters`, every letter outline, to be filled; and
 * `boxes`, the box of every letter nothing can draw, to be drawn as lines.
 * Either is empty where the run has none.
 */
export function textRunPaths(layout, left, baseline) {
  const round = (num) => parseFloat(num.toFixed(4));
  return {
    letters: layout.pieces.filter((piece) => piece.kind === 'path')
      .map((piece) => transformPath(piece.d, 1, left + piece.x, baseline)).join(''),
    boxes: layout.pieces.filter((piece) => piece.kind === 'box')
      .map((box) => `M${round(left + box.x)},${round(baseline - box.height)}h${round(box.width)}v${round(box.height)}h${round(-box.width)}z`)
      .join(''),
  };
}

/**
 * The `<text>` element of a laid-out run that the device's own font draws,
 * with the run's origin at `left` and its baseline at `baseline`; empty for
 * a run drawn with shapes.
 *
 * @param {object} paint
 * @param {string} paint.fill - The colour of the letters.
 * @param {number} [paint.outline] - A line width to draw them with as well.
 */
export function textRunDeviceText(layout, left, baseline, { fill, outline }) {
  return layout.pieces.filter((piece) => piece.kind === 'device')
    .map((piece) => deviceTextElement({
      text: piece.text, x: left + piece.x, y: baseline, size: piece.size,
      lang: piece.lang, direction: piece.direction, advance: piece.length, fill, outline,
    })).join('');
}
