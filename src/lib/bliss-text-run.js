/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { alphabetData, textOnlyLetterShapes, textOnlyKerning, letterBoxCuts } from '../external-font-data/liberation-sans-svg-path-data.js';
import { pathInkBounds, transformPath } from './bliss-path-bounds.js';
import { asXmlText, deviceTextElement, textDirection } from './bliss-text-measure.js';
import {
  TEXT_EM_SIZE, TEXT_BASELINE, LETTER_OUTLINE_LIFT, LINE_BREAK_PATTERN, descendsBelowTextBaseline,
} from './bliss-constants.js';

/**
 * The room between the boxes of two letters that follow each other. A
 * letter's box is its font width less a cut at each end, so with nothing
 * else said the room is the two cuts: the letters then stand at the font's
 * own spacing, each a full font width after the one before. The pair's
 * kerning closes the room, the letter spacing widens it (or narrows it, where
 * negative), and all of it follows the size.
 *
 * The one rule for how far a letter stands from the letter before it: a run
 * laid out here and two letter characters of the element tree both ask it.
 *
 * @param {number} [kerning] - What the first letter's rule takes off for the second.
 * @param {number} [letterSpace] - The letter spacing, in grid units at the built-in size.
 * @param {number} [scale] - The size of the run over the built-in size.
 * @returns {number}
 */
export const letterGap = (kerning = 0, letterSpace = 0, scale = 1) => (letterBoxCuts + letterSpace - kerning) * scale;

// The letter spacing a caption is laid out with: its letters stand a fixed
// 0.8 from box to box, whatever spacing the texts of the picture have.
export const CAPTION_LETTER_SPACE = 0.8 - letterBoxCuts;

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
// an emoji joined from several. Without a segmenter, one code point. Exported
// so every reader that counts the letters of a text counts them the same way.
export const lettersOf = (text) => (segmenter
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

// The built-in shape a letter is drawn with, as it is written in a text: a
// tab or a line break as the space it takes the room of.
const shapeOfWritten = (letter) => builtInShape(letter.replace(DRAWN_AS_SPACE, ' '));

/**
 * The letters of a text, as written, where every one of them has a built-in
 * shape; null where one has none. Such a text is drawn letter by letter from
 * the built-in shapes, so each letter can be a character of its own.
 *
 * @param {string} text
 * @returns {string[] | null}
 */
export const builtInLettersOf = (text) => {
  const letters = lettersOf(String(text));
  return letters.length > 0 && letters.every((letter) => shapeOfWritten(letter) !== null) ? letters : null;
};

/**
 * The letter a written letter is drawn as, which is the name a pair is
 * kerned by: composed, and a no-break space, a tab or a line break as a
 * space. A letter with no built-in shape is its own name.
 *
 * @param {string} letter
 * @returns {string}
 */
export const drawnLetterOf = (letter) => shapeOfWritten(letter)?.char ?? letter;

/**
 * The kerning table of a built-in letter, as two letter characters of the
 * element tree are kerned by it: the rules the letter holds itself, and under
 * them its rules for the text-only characters, so one lookup answers what a
 * run laid out as one text answers. Null for a letter with no built-in shape.
 *
 * @param {string} letter - The letter as written.
 * @returns {Record<string, number> | null}
 */
export const letterKerningRulesOf = (letter) => {
  const shape = shapeOfWritten(letter);
  if (shape === null) return null;
  return { ...ownValue(textOnlyKerning, shape.char), ...shape.kerningRules };
};

/**
 * The built-in shape data of one letter as written (its outline from the
 * font's origin, its width, its lowest point, the cut its box starts after);
 * null where the text is not exactly one letter with a built-in shape.
 *
 * @param {string} text
 * @returns {object | null}
 */
export const builtInLetterShapeOf = (text) => {
  const letters = lettersOf(String(text));
  return letters.length === 1 ? shapeOfWritten(letters[0]) : null;
};

// Measured once for each shape: where its ink lies from the font's own origin
// of the letter, at the built-in size. Null for the space.
const shapeInks = new WeakMap();
const inkOfShape = (shape) => {
  if (!shapeInks.has(shape)) {
    const box = pathInkBounds(shape.getPath());
    shapeInks.set(shape, box && { left: box.minX, right: box.maxX });
  }
  return shapeInks.get(shape);
};

// A letter's outline from the font's own origin of the letter, on the
// baseline, at a scale. Lifted by the same hair as a letter character's own
// shape, so the two draw alike. The cut that gives a letter its box is kept
// out of it: the outline is rounded here and again where it is placed, so a
// cut taken off here would decide the last digit of a run placed by its ink
// (a caption), which has nothing to do with the cut.
const shapeOutlines = new WeakMap();
const outlineOfShape = (shape, scale) => {
  if (!shapeOutlines.has(shape)) shapeOutlines.set(shape, new Map());
  const outlines = shapeOutlines.get(shape);
  if (!outlines.has(scale)) {
    outlines.set(scale, transformPath(
      shape.getPath(), scale, 0, -(TEXT_BASELINE + LETTER_OUTLINE_LIFT) * scale,
    ));
  }
  return outlines.get(scale);
};

// What is laid out: one entry for each letter, with the room it takes from
// its own origin (`left` to `right`: its ink, or its whole width where it has
// none) and its advance (`width`). A built-in letter's origin is the font's,
// and its box starts `boxLeft` after it: the cut.
const builtInItem = (shape, scale) => {
  const ink = inkOfShape(shape);
  const width = shape.width * scale;
  const boxLeft = shape.leftSideBearing * scale;
  return ink === null
    ? { shape, boxLeft, left: 0, right: width, width }
    : { shape, boxLeft, left: ink.left * scale, right: ink.right * scale, width, piece: { kind: 'path', d: outlineOfShape(shape, scale) } };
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

// Two built-in letters stand by the rule of letterGap, box to box: their
// boxes start the same way after their origins, so origin to origin is the
// same step. Next to a
// box or a drawer's piece the same room is left from ink to ink: a font's
// advance and this letter spacing cannot be mixed, ink can.
const place = (items, scale, letterSpace) => {
  let previous = null;
  for (const item of items) {
    if (previous === null) {
      item.x = 0;
    } else if (previous.shape && item.shape) {
      item.x = previous.x + previous.width + letterGap(pairKerning(previous.shape, item.shape), letterSpace, scale);
    } else {
      item.x = previous.x + previous.right + letterGap(0, letterSpace, scale) - item.left;
    }
    previous = item;
  }
};

// Where a letter's box starts along the run: at its origin, but for a
// built-in letter.
const boxStart = (item) => item.x + (item.boxLeft ?? 0);

// A letter as it is drawn: a no-break space as the space it takes the room of.
const letterAsDrawn = (letter) => (letter === NO_BREAK_SPACE ? ' ' : letter);

// The cut at one end of a letter's box, at the built-in size.
const LETTER_BOX_CUT = letterBoxCuts / 2;

// How many letters a part of a run holds at most, where a letter's place is
// worked out from the part (see lettersInWhole). Sixteen is longer than
// nearly every word, so the first letters of a run, and every run that
// short, are placed from the start of the run.
const PLACING_REACH = 16;

const isSpace = (letter) => letter === ' ' || letter === NO_BREAK_SPACE;

// The letter a letter of a run that is drawn whole is placed from: the text
// from that one through the letter is what is asked for.
//
// The first letters of a run are placed from its start. A later letter is
// placed from the last space before it: a font joins and kerns the letters
// of a word and no further, so the text from that space is drawn as it is in
// the run. A part cut inside a word is not: its first letter is drawn as the
// first of a word, which in a script whose letters join is another shape. So
// only where no space is near enough is a letter placed from as many letters
// back as a part may hold, which is exact where letters do not join.
const placedFrom = (letters, index) => {
  if (index < PLACING_REACH) return 0;
  const furthest = index + 1 - PLACING_REACH;
  for (let at = index - 1; at > furthest; at -= 1) {
    if (isSpace(letters[at])) return at;
  }
  return furthest;
};

// Where each letter stands inside a run that is drawn whole, by a font this
// file never sees. `lengthOf` answers how long a part of the run is when the
// same font draws it alone, or nothing where it cannot.
//
// A letter starts where the text through it ends, less the letter alone. The
// length of the text before it would not do: a font kerns a pair by
// shortening its first letter, so the text before a letter is longer than
// where the letter starts. Where one of the two lengths cannot be had the
// letter starts where the text before it ends, and where that cannot be had
// either, at its even share of the run. A letter of a joined script is drawn
// another way in a word than alone, so its place is near and not exact; it is
// kept from lying before the letter that precedes it and past the end of the
// run.
//
// The text through a letter is asked for from the start of the run for the
// first letters only (see PLACING_REACH). Past them it is a part of the run,
// from an earlier letter through this one, and ends that part's length after
// where the earlier letter starts: whatever draws the run shapes every text
// it is asked for from its first letter, so asking for the whole text through
// each letter costs the length of the run squared.
//
// A letter's box is its own width less the cut at each end, as a built-in
// letter's is, and ends no later than the next letter's box starts (the last
// one's: one cut before the run ends). A letter narrower than the two cuts
// has a box of no width, which starts no later than one cut before the run
// ends. So the boxes of the run reach from one cut after its start to one cut
// before its end. Places are counted along the
// run from its start edge, which is the right end of a run written from right
// to left; `x` is the left edge of the box from the left end of the run.
//
// Answered with the letters: `starts`, where each letter is written from
// along the run, and how far the run reaches beside its first and its last
// letter's box (`lead` to the left of the first, `trail` to the right of
// the last). The first letter of a run written from right to left is its
// rightmost, so such a run reaches left of it by nearly its whole length.
const lettersInWhole = (letters, advance, lengthOf, direction, scale) => {
  const cut = LETTER_BOX_CUT * scale;
  const count = letters.length;
  const lengths = new Map([[letters.join(''), advance]]);
  const length = (text) => {
    if (!lengths.has(text)) {
      const answer = lengthOf(text);
      lengths.set(text, Number.isFinite(answer) ? answer : null);
    }
    return lengths.get(text);
  };
  const parts = letters.map((_, index) => length(letters.slice(placedFrom(letters, index), index + 1).join('')));
  const alone = letters.map(length);

  // Where each letter starts, and where the text through it ends (null where
  // its part of the run has no length).
  const starts = [];
  const through = [];
  letters.forEach((_, index) => {
    if (index === 0) {
      starts.push(0);
      through.push(parts[0]);
      return;
    }
    const end = parts[index] === null ? null : starts[placedFrom(letters, index)] + parts[index];
    const start = end !== null && alone[index] !== null
      ? end - alone[index]
      : through[index - 1] !== null ? through[index - 1] : (advance * index) / count;
    starts.push(Math.min(Math.max(start, starts[index - 1]), advance));
    through.push(end);
  });

  const boxes = letters.map((_, index) => {
    const isLast = index + 1 === count;
    const next = isLast ? advance : starts[index + 1];
    const own = alone[index] ?? next - starts[index];
    const start = Math.min(starts[index] + cut, Math.max(cut, advance - cut));
    const end = Math.min(starts[index] + own - cut, isLast ? next - cut : next + cut);
    const width = Math.max(0, end - start);
    return { x: direction === 'rtl' ? advance - start - width : start, width };
  });
  const last = boxes[count - 1];
  return {
    letters: letters.map((letter, index) => ({
      letter: letterAsDrawn(letter),
      x: boxes[index].x,
      width: boxes[index].width,
      advance: index + 1 < count ? boxes[index + 1].x - boxes[index].x : boxes[index].width,
    })),
    starts,
    lead: boxes[0].x - Math.min(...boxes.map((box) => box.x)),
    trail: Math.max(...boxes.map((box) => box.x + box.width)) - last.x - last.width,
  };
};

// One answer, worked out the first time it is asked for.
const once = (work) => {
  let answer = null;
  return () => (answer ??= work());
};

// The letters of a run that is drawn whole and how far it reaches beside
// them, worked out when one of them is first asked for: a caption is such a
// run too and asks for none, and every letter costs two more questions to
// whatever draws the run.
const withLettersWhenAsked = (layout, lettersOfRun) => {
  for (const field of ['letters', 'lead', 'trail']) {
    Object.defineProperty(layout, field, { enumerable: true, get: () => lettersOfRun()[field] });
  }
  return layout;
};

// What draws each run that was laid out here, kept beside the layout: the
// fields of a layout say where things stand, and a caller that draws a
// stretch of a run needs to know what the run was drawn by.
const layoutSources = new WeakMap();
const drawnBy = (layout, source) => {
  layoutSources.set(layout, source);
  return layout;
};

/**
 * What draws a run that layoutTextRun laid out: `'shapes'` (every letter has
 * a built-in shape), `'drawer'` (the app's text drawer, the whole run),
 * `'device'` (the device's own font, the whole run) or `'letters'` (letter
 * by letter: its built-in shape, else the drawer's, else a box).
 *
 * @param {object} layout - What layoutTextRun returned.
 * @returns {'shapes' | 'drawer' | 'device' | 'letters'}
 */
export const textRunSourceOf = (layout) => layoutSources.get(layout);

const layoutOf = (items, letters, descends, missing) => {
  const advance = items.length === 0 ? 0 : items[items.length - 1].x + items[items.length - 1].width;
  const inkLeft = items.length === 0 ? 0 : Math.min(...items.map((item) => item.x + item.left));
  const inkRight = items.length === 0 ? 0 : Math.max(...items.map((item) => item.x + item.right));
  return {
    pieces: items.filter((item) => item.piece).map((item) => ({ ...item.piece, x: item.x })),
    letters: letters.map((letter, index) => ({
      letter: letterAsDrawn(letter),
      x: boxStart(items[index]),
      width: items[index].width,
      advance: index + 1 < items.length ? boxStart(items[index + 1]) - boxStart(items[index]) : items[index].width,
    })),
    advance,
    inkLeft,
    inkRight,
    descends,
    missing,
  };
};

// A run the device's own font draws, as one piece. A space at either end is
// counted by its width, as it is among the built-in letters: the measured ink
// edge lies past it. A run from right to left starts at its right end. Its
// letters are those of the run as written, each placed by what the measurer
// answers for a part of the run laid out as the run is.
//
// A letter spacing is added here, between the letters of a run from left to
// right, as it is between built-in letters: every letter stands where the
// font puts it, plus the spacing for each letter before it, under zero or
// not. The device is asked for nothing with a spacing. The piece of such a
// run holds each letter with where it is written from, and the run reaches
// beside its first and last letter as it does with no spacing, so what
// follows it moves with its last letter. Its right ink edge is moved with
// the last letter too. Not spaced: a run of one letter, a run written from
// right to left, and a run laid out where the device keeps its own spacing.
const deviceLayout = (run, size, measured, descends, letters, env, letterSpace) => {
  const { text = run, advance, lang = '', direction = 'ltr' } = measured;
  const scale = size / TEXT_EM_SIZE;
  const spaceFirst = /^\s/.test(text);
  const spaceLast = /\s$/.test(text);
  const [spaceLeft, spaceRight] = direction === 'rtl' ? [spaceLast, spaceFirst] : [spaceFirst, spaceLast];
  const inkLeft = spaceLeft ? 0 : measured.inkLeft;
  const inkRight = spaceRight ? advance : measured.inkRight;
  const lengthOf = (part) => env.measurer.advanceOf?.(part, size, direction) ?? null;
  const inWhole = once(() => lettersInWhole(letters, advance, lengthOf, direction, scale));
  const spacing = direction === 'rtl' || env.deviceOwnSpacing || letters.length < 2 ? 0 : letterSpace * scale;
  const piece = { kind: 'device', text, x: 0, length: advance, size, lang, direction };
  const layout = { pieces: [piece], advance, inkLeft, inkRight, descends, missing: [] };
  if (spacing === 0) return withLettersWhenAsked(layout, inWhole);

  const wider = (letters.length - 1) * spacing;
  const written = once(() => inWhole().starts.map((start, index) => ({ text: asXmlText(letters[index]), x: start + index * spacing })));
  piece.length = advance + wider;
  Object.defineProperty(piece, 'letters', { enumerable: true, get: written });
  layout.advance = advance + wider;
  layout.inkRight = inkRight + wider;
  return withLettersWhenAsked(layout, once(() => {
    const { letters: places, lead, trail } = inWhole();
    return {
      letters: places.map((place, index) => ({
        ...place,
        x: place.x + index * spacing,
        advance: index + 1 < places.length ? place.advance + spacing : place.advance,
      })),
      lead,
      trail,
    };
  }));
};

/**
 * Lays out one run of text on one line: where each letter is drawn, and with
 * what. Tried in this order: the built-in letter shapes; the app's text
 * drawer for the whole run; the device's own font, measured; then letter by
 * letter, each with its built-in shape, else the drawer's, else an empty box.
 *
 * Everything is in grid units at `size`, along the run from x 0, where the
 * first letter is written from, with the baseline at y 0 and y growing
 * downwards. A built-in letter is written from the font's own origin, and
 * its box starts the cut after that.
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
 *   where that is not the text asked for. Null where it cannot. It is never
 *   asked with a letter spacing. Its `advanceOf(part, size, direction)`,
 *   where it has one, answers how long a part of the run is when drawn
 *   alone, laid out in that direction.
 * @param {boolean} [env.deviceOwnSpacing] - True where a run the device's
 *   font draws keeps the font's own spacing whatever `letterSpace` is: a
 *   caption, whose letter spacing is a rule for the boxes of built-in
 *   letters.
 * @param {number} [letterSpace] - The letter spacing: how much wider than the
 *   font's own spacing the letters stand, in grid units at the built-in size
 *   (negative: narrower). See letterGap. In a run the device's font draws
 *   from left to right it is added between the letters, each of which is
 *   then written at its own place (see deviceLayout); a run the app's drawer
 *   draws comes back as one finished outline and does not take it.
 * @param {'drawer' | 'device' | 'letters' | null} [source] - For a stretch of
 *   a longer run: what draws that run (see textRunSourceOf), so the stretch
 *   is drawn by the same, whatever its own letters are. A stretch the source
 *   cannot draw alone goes on down the order. Null for a run of its own.
 * @returns {{
 *   pieces: Array<{kind: 'path', d: string, x: number}
 *     | {kind: 'box', x: number, width: number, height: number}
 *     | {kind: 'device', text: string, x: number, length: number, size: number,
 *       lang: string, direction: 'ltr' | 'rtl', letters?: Array<{text: string, x: number}>}>,
 *   letters: Array<{letter: string, x: number, width: number, advance: number}>,
 *   advance: number, inkLeft: number, inkRight: number,
 *   descends: boolean, missing: string[], lead?: number, trail?: number
 * }} `pieces`: what to draw, each from its own origin at `x`; a box stands on
 *   the baseline. A device piece whose letters stand a letter spacing apart
 *   holds them (`letters`): each as it is written and where it is written
 *   from, from the piece's own origin. `letters`: one entry for each letter, in reading order:
 *   the letter as it is drawn (a no-break space, like a tab or a line break,
 *   as a space), where its box starts, how wide its box is and how far the
 *   next letter's starts from there (its own box's width for the last). In a
 *   run a drawer or the device's font draws whole, each letter's place is
 *   worked out from the lengths of parts of the run (see lettersInWhole) the
 *   first time `letters` is read; a letter of a run written from right to
 *   left stands to the left of the one before it, so the way to the next is
 *   under zero there. A neighbour of the run stands by the boxes of its
 *   letters: the first one's starts one cut after the run does, which is not
 *   x 0. `inkLeft` and `inkRight`: the edges of what is drawn, a space at
 *   either end counted by its width. `descends`: whether a letter
 *   reaches under the baseline, from the built-in data alone (a letter with
 *   no built-in shape counts as descending), so the answer is the same
 *   whatever draws the run. `missing`: the letters drawn as boxes, each once.
 *   `lead` and `trail`, of a run a drawer or the device's font draws whole:
 *   how far the run reaches left of its first letter's box and right of its
 *   last letter's, taken with no letter spacing.
 */
export function layoutTextRun(text, size, env = {}, letterSpace = 0, source = null) {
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

  // A run with a letter that has no built-in shape is drawn whole where
  // something can, and so is a stretch of a run that is.
  const wholeFirst = source === null ? shapes.includes(null) : source !== 'letters' && letters.length > 0;
  if (wholeFirst) {
    const drawn = source === 'device' ? null : drawerFor(run);
    if (drawn !== null) {
      const item = { ...drawnItem(drawn), x: 0 };
      const lengthOf = (part) => drawerFor(part)?.advance ?? null;
      return drawnBy(withLettersWhenAsked(layoutOf([item], [], descends, []),
        once(() => lettersInWhole(letters, drawn.advance, lengthOf, textDirection(run), scale))), 'drawer');
    }
    const measured = env.measurer?.(run, size) ?? null;
    if (measured !== null) return drawnBy(deviceLayout(run, size, measured, descends, letters, env, letterSpace), 'device');
  }

  const missing = new Set();
  const items = letters.map((letter, index) => {
    if (shapes[index] !== null) return builtInItem(shapes[index], scale);
    const drawn = drawerFor(letter);
    if (drawn !== null) return drawnItem(drawn);
    missing.add(letter);
    return boxItem(scale);
  });
  place(items, scale, letterSpace);
  return drawnBy(layoutOf(items, letters, descends, [...missing]), shapes.includes(null) ? 'letters' : 'shapes');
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
      lang: piece.lang, direction: piece.direction, advance: piece.length, fill, outline, letters: piece.letters,
    })).join('');
}
