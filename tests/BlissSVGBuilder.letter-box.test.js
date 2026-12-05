import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';
import { alphabetData, textOnlyLetterShapes } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins the box a letter stands by among Bliss characters: its font width
 * less the same cut at each end, so a letter is as far from a symbol before
 * it as from one after it, and a text of built-in letters stands by the same
 * box as the same X letters.
 *
 * Covers:
 * - The cut: 136 of 356 font units at each end of every built-in letter,
 *   with the letter's width unchanged.
 * - A letter between two Bliss lines, ink to ink, on both sides.
 * - An inline text of built-in letters taking the room of the same X
 *   letters: the frame, where every letter is drawn, what a margin of 0 cuts.
 *
 * Does NOT cover:
 * - The room between two letters of a word, see
 *   `BlissSVGBuilder.letter-space.test.js`.
 * - The box of a run the device's font or a text drawer draws, which stands
 *   by its ink, see `BlissSVGBuilder.device-text.test.js` and
 *   `BlissSVGBuilder.text-drawer.test.js`.
 * - A letter's top and bottom, see `BlissSVGBuilder.letter-bottom.test.js`.
 */

const FONT_UNITS = 356;
// A Bliss line is drawn on its centre, half the line width to each side.
const HALF_LINE = 0.25;

const svgOf = (input) => new BlissSVGBuilder(input).svgCode;
const viewBoxOf = (input) => /viewBox="([^"]*)"/.exec(svgOf(input))[1];
const subPathsOf = (svg, pattern) => [...svg.matchAll(pattern)].flatMap(([, d]) => d.split(/(?=M)/).filter(Boolean));
const letterSubPaths = (input) => subPathsOf(svgOf(input), /<path\b[^>]*\bfill="[^"]*"[^>]*\bd="([^"]*)"/g);
const lineSubPaths = (input) => subPathsOf(svgOf(input), /<path d="([^"]+)"\/>/g);
const startsOf = (input) => letterSubPaths(input).map((d) => /^M(-?[\d.]+),(-?[\d.]+)/.exec(d).slice(1).map(Number));

// Ink to ink: from the line before a letter to it, and from it to the line after.
const roomAround = (letter) => {
  const inks = letterSubPaths(`VL8/${letter}/VL8`).map(pathInkBounds);
  const [before, after] = lineSubPaths(`VL8/${letter}/VL8`).map(pathInkBounds);
  return {
    before: Math.min(...inks.map((ink) => ink.minX)) - (before.maxX + HALF_LINE),
    after: (after.minX - HALF_LINE) - Math.max(...inks.map((ink) => ink.maxX)),
  };
};

describe('BlissSVGBuilder letter box', () => {
  describe('when a letter\'s box is cut from its font width', () => {
    it.each([
      ['a letter of the X codes', alphabetData],
      ['a character only a text draws', textOnlyLetterShapes],
    ])('cuts 136 font units at each end of %s', (_, shapes) => {
      const cuts = Object.values(shapes).flatMap((shape) => [shape.leftSideBearing, shape.rightSideBearing]);
      expect(new Set(cuts)).toEqual(new Set([parseFloat((136 / FONT_UNITS).toFixed(7))]));
    });

    it('keeps the width of the box: the font width less both cuts', () => {
      // H is 1479 font units wide.
      expect(alphabetData.XH.width).toBeCloseTo((1479 - 272) / FONT_UNITS, 10);
    });

    it('leaves H the same room inside its box at both ends', () => {
      const [h] = new BlissSVGBuilder('XH').groups[0].children;
      const ink = pathInkBounds(letterSubPaths('XH')[0]);
      // H has 0.47 of room in the font at each side, and 0.38 is cut from each.
      expect(ink.minX - h.x).toBeCloseTo(0.09, 2);
      expect(h.x + h.width - ink.maxX).toBeCloseTo(0.09, 2);
    });
  });

  describe('when a letter stands between two Bliss lines', () => {
    it('leaves two lines 1.5 apart, ink to ink, to compare with', () => {
      const [first, second] = lineSubPaths('VL8/VL8').map(pathInkBounds);
      expect(second.minX - first.maxX - 2 * HALF_LINE).toBeCloseTo(1.5, 10);
    });

    // Each letter keeps the room the font gives it, so the three stand at
    // three distances: A nearest, H farthest.
    it.each([
      ['XH', 1.84],
      ['Xo', 1.61],
      ['XA', 1.38],
    ])('stands %s as far from the line before it as from the line after it: %s', (letter, room) => {
      const { before, after } = roomAround(letter);
      expect(before).toBeCloseTo(room, 2);
      expect(after).toBeCloseTo(room, 2);
    });

    it.each(['H', 'o', 'A'])('stands the text !%s! from both lines as the X letter stands', (letter) => {
      const text = roomAround(`!${letter}!`);
      const xLetter = roomAround(`X${letter}`);
      expect(text.before).toBeCloseTo(xLetter.before, 3);
      expect(text.after).toBeCloseTo(xLetter.after, 3);
    });
  });

  describe('when an inline text holds built-in letters only', () => {
    it.each(['Karl', 'Anna', 'AVA', 'Hello', 'job'])('takes the frame of the same X letters: %s', (word) => {
      expect(viewBoxOf(`!${word}!`)).toBe(viewBoxOf(`X${word}`));
    });

    it('takes their frame between two symbols too', () => {
      expect(viewBoxOf('B313/!Karl!/B291')).toBe(viewBoxOf('B313/XKarl/B291'));
    });

    // A text's letters are written with four decimals throughout and an X
    // letter's start is rounded once, so the two may differ in the last digit.
    it.each([
      ['!Karl!', 'XKarl'],
      ['!Anna!', 'XAnna'],
      ['B313/!Karl!/B291', 'B313/XKarl/B291'],
    ])('draws every letter of %s where %s draws it', (text, xLetters) => {
      const drawn = startsOf(text);
      const expected = startsOf(xLetters);
      expect(drawn).toHaveLength(expected.length);
      const apart = drawn.map(([x, y], index) => Math.max(Math.abs(x - expected[index][0]), Math.abs(y - expected[index][1])));
      expect(Math.max(...apart)).toBeLessThan(0.00011);
    });

    it('lets a margin of 0 cut from !AVA! what it cuts from XAVA', () => {
      // An A reaches out of its box at both sides.
      expect(viewBoxOf('[margin=0]||!AVA!')).toBe(viewBoxOf('[margin=0]||XAVA'));
      expect(startsOf('[margin=0]||!AVA!')[0][0]).toBeCloseTo(startsOf('[margin=0]||XAVA')[0][0], 3);
    });

    it('reports the width of the run\'s box as the character\'s width, not the width of its ink', () => {
      const [text] = new BlissSVGBuilder('!AVA!').groups[0].children;
      const xLetters = new BlissSVGBuilder('XAVA').groups[0].children;
      expect(text.width).toBeCloseTo(xLetters[2].x + xLetters[2].width, 10);
    });
  });

  describe('when an X run holds a hyphen', () => {
    // Such a run is one character; every letter of it has a built-in shape.
    it('draws its first letters where the same X letters without the hyphen are drawn', () => {
      const without = startsOf('XAnna');
      const withHyphen = startsOf('XAnna-Karin').slice(0, without.length);
      // A and a are two outlines each.
      expect(without).toHaveLength(6);
      const apart = withHyphen.map(([x], index) => Math.abs(x - without[index][0]));
      expect(Math.max(...apart)).toBeLessThan(0.00011);
    });
  });
});
