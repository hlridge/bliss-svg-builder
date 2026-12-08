import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import {
  alphabetData,
  textOnlyLetterShapes,
  textOnlyKerning,
} from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins the letter shapes that exist for text drawing only: the 43 printable
 * ASCII characters with no X code (the space, the digits, punctuation), their
 * kerning beside the existing letters, and that adding them leaves X input
 * reading exactly as before.
 *
 * Covers:
 * - `textOnlyLetterShapes` holding exactly those 43 characters, in the entry
 *   format of the existing letters (path, width, height, char, side bearings).
 * - The space as a letter with no ink: an empty path and the width every
 *   letter's formula gives it.
 * - Every printable ASCII character (32 to 126) having a shape in exactly one
 *   of the two exports.
 * - `textOnlyKerning` holding the pairs of an existing letter followed by one
 *   of the 43, apart from the existing letters' own kerning rules.
 * - None of the 43 being a defined code, so that X input reads as before:
 *   `X1` stays an unknown code, `Xhello-world` stays one character with the
 *   save it has.
 *
 * Does NOT cover:
 * - Drawing text with these shapes (nothing reads them yet).
 * - The existing letters' shapes and X codes, see
 *   `BlissSVGBuilder.external-glyphs.test.js` and `BlissParser.x-codes.test.js`.
 * - X runs holding a letter with no outline, drawn as text, see
 *   `BlissSVGBuilder.text-fallback.test.js` and
 *   `BlissSVGBuilder.x-run-characters.test.js`.
 */

const TEXT_ONLY_CHARACTERS = [...' !"#$%&\'()*+,-./0123456789:;<=>?@[\\]^_`{|}~'];
const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index));
const FONT_UNITS_PER_GRID_UNIT = 356;

const kerningPairs = Object.entries(textOnlyKerning)
  .flatMap(([first, rules]) => Object.keys(rules).map(second => [first, second]));

describe('BlissSVGBuilder ASCII letter shapes', () => {
  describe('when reading the text-only shapes', () => {
    it('holds exactly the 43 printable ASCII characters that have no X code', () => {
      expect(TEXT_ONLY_CHARACTERS).toHaveLength(43);
      expect(Object.keys(textOnlyLetterShapes).sort())
        .toEqual(TEXT_ONLY_CHARACTERS.map(char => `X${char}`).sort());
    });

    it.each(TEXT_ONLY_CHARACTERS)('stores %j under its own character with a width above 0', (char) => {
      const shape = textOnlyLetterShapes[`X${char}`];

      expect(shape.char).toBe(char);
      expect(shape.width).toBeGreaterThan(0);
      expect(Number.isFinite(shape.height)).toBe(true);
    });

    it.each(TEXT_ONLY_CHARACTERS.filter(char => char !== ' '))('draws %j as a path that starts with a move', (char) => {
      expect(textOnlyLetterShapes[`X${char}`].getPath()).toMatch(/^M-?\d/);
    });

    it.each([
      ['!', 16],
      ['"', 13.29],
      ['~', 14.45],
      ['0', 16.06],
    ])('gives %j the bottom of its path, %s, as its height', (char, height) => {
      expect(textOnlyLetterShapes[`X${char}`].height).toBe(height);
    });

    it('carries the side bearings and the rule name of the existing letters', () => {
      const { specialRule, leftSideBearing, rightSideBearing } = alphabetData.Xa;

      for (const shape of Object.values(textOnlyLetterShapes)) {
        expect(shape).toMatchObject({ specialRule, leftSideBearing, rightSideBearing });
      }
    });
  });

  describe('when reading the space', () => {
    it('has no ink', () => {
      expect(textOnlyLetterShapes['X '].getPath()).toBe('');
    });

    it('is as wide as the letter formula makes its advance of 569 font units', () => {
      expect(textOnlyLetterShapes['X '].width).toBeCloseTo(0.834, 3);
    });

    it('is kerned toward a following A', () => {
      expect(textOnlyLetterShapes['X '].kerningRules.A).toBeCloseTo(113 / FONT_UNITS_PER_GRID_UNIT, 10);
    });
  });

  describe('when looking up any printable ASCII character', () => {
    it.each(PRINTABLE_ASCII)('finds %j in exactly one of the two exports', (char) => {
      const homes = [alphabetData, textOnlyLetterShapes].filter(shapes => Object.hasOwn(shapes, `X${char}`));

      expect(homes).toHaveLength(1);
    });
  });

  describe('when reading the text-only kerning', () => {
    it('holds 37 pairs', () => {
      expect(kerningPairs).toHaveLength(37);
    });

    it.each(kerningPairs)('pairs the existing letter %j with the text-only character %j', (first, second) => {
      expect(Object.hasOwn(alphabetData, `X${first}`)).toBe(true);
      expect(Object.hasOwn(textOnlyLetterShapes, `X${second}`)).toBe(true);
      expect(textOnlyKerning[first][second]).toBeGreaterThan(0);
    });

    it.each(kerningPairs)('leaves the pair %j then %j out of the existing letter\'s own rules', (first, second) => {
      // An X run reads the existing rules only, so a pair added there would move it.
      expect(alphabetData[`X${first}`].kerningRules?.[second]).toBeUndefined();
    });

    it.each([
      ['T', '.', 227],
      ['Y', ',', 264],
      ['A', ' ', 113],
      ['W', '-', 37],
    ])('kerns %j then %j by %s font units', (first, second, fontUnits) => {
      expect(textOnlyKerning[first][second]).toBeCloseTo(fontUnits / FONT_UNITS_PER_GRID_UNIT, 10);
    });
  });

  describe('when X input names one of the 43', () => {
    it.each(TEXT_ONLY_CHARACTERS)('does not define the code X%s', (char) => {
      expect(BlissSVGBuilder.isDefined(`X${char}`)).toBe(false);
    });

    it('reads X1 as the unknown code it was', () => {
      const builder = new BlissSVGBuilder('X1');

      expect(builder.warnings.map(warning => warning.code)).toEqual(['UNKNOWN_CODE']);
      expect(builder.toString()).toBe('X1');
    });

    it('reads Xhello-world as one character for each letter, saved as a text', () => {
      const builder = new BlissSVGBuilder('Xhello-world');

      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].glyphs).toEqual(
        [...'hello-world'].map((letter) => ({ parts: [{ text: letter }] })),
      );
      expect(builder.toString()).toBe('!hello-world!');
    });
  });
});
