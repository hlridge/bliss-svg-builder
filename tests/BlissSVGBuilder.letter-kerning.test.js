import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { alphabetData } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins the direction a pair of letters is kerned in: the gap after a letter
 * is the letter gap less the rule that letter holds for the letter that
 * follows it, as the font kerns the pair in reading order.
 *
 * Covers:
 * - A pair whose rule exists one way round only (T before a, V before a):
 *   kerned in that order, the plain letter gap in the other.
 * - A pair that holds the same rule both ways round (A and V).
 * - The rule taken from the gap the `external-glyph-space` option sets.
 * - A custom letter's own rules, read the same way round, and a custom
 *   letter whose character is the name of something every object has.
 *
 * Does NOT cover:
 * - Kerning between Bliss characters, see
 *   `BlissSVGBuilder.digit-kerning.test.js`.
 * - A letter keeping its kerning under a bracket option, see
 *   `BlissSVGBuilder.external-glyphs.test.js`.
 * - The same pairs inside an inline text, see `bliss-text-run.test.js`.
 */

// The letter gap with nothing set: the font's own room between two letter
// boxes (each box is its font width less 136 of 356 font units at each end).
const LETTER_GAP = 272 / 356;
const ruleOf = (first, second) => alphabetData[`X${first}`].kerningRules?.[second];

const gaps = (input) => {
  const chars = new BlissSVGBuilder(input).groups[0].children;
  return chars.slice(1).map((char, i) => char.x - (chars[i].x + chars[i].width));
};

const CUSTOM = {
  LK_WIDE: { type: 'externalGlyph', getPath: () => 'M0,12h3v4h-3z', width: 3, char: 'W', kerningRules: { a: 0.5 } },
  LK_NAMED: { type: 'externalGlyph', getPath: () => 'M0,12h3v4h-3z', width: 3, char: 'constructor' },
};

describe('BlissSVGBuilder letter kerning', () => {
  beforeAll(() => {
    BlissSVGBuilder.define(CUSTOM);
  });

  afterAll(() => {
    for (const code of Object.keys(CUSTOM)) BlissSVGBuilder.removeDefinition(code);
  });

  describe('when only the first letter holds a rule for the second', () => {
    it.each([
      ['T', 'a'], ['V', 'a'], ['T', 'o'], ['Y', 'a'],
    ])('pulls %s and %s together by the rule of the first', (first, second) => {
      expect(ruleOf(first, second)).toBeGreaterThan(0);
      expect(gaps(`X${first}${second}`)[0]).toBeCloseTo(LETTER_GAP - ruleOf(first, second), 10);
    });

    it.each([
      ['a', 'T'], ['a', 'V'], ['o', 'T'], ['a', 'Y'],
    ])('leaves the plain letter gap between %s and %s', (first, second) => {
      expect(ruleOf(first, second)).toBeUndefined();
      expect(gaps(`X${first}${second}`)[0]).toBeCloseTo(LETTER_GAP, 10);
    });

    it('kerns each pair of a run by itself (XTaT)', () => {
      const [afterT, afterA] = gaps('XTaT');
      expect(afterT).toBeCloseTo(LETTER_GAP - ruleOf('T', 'a'), 10);
      expect(afterA).toBeCloseTo(LETTER_GAP, 10);
    });

    it('kerns letters written as separate characters as it kerns a run (XV/Xa)', () => {
      expect(gaps('XV/Xa')[0]).toBeCloseTo(LETTER_GAP - ruleOf('V', 'a'), 10);
      expect(gaps('Xa/XV')[0]).toBeCloseTo(LETTER_GAP, 10);
    });
  });

  describe('when both letters hold the same rule for each other', () => {
    it('kerns XAV and XVA alike', () => {
      expect(ruleOf('A', 'V')).toBe(ruleOf('V', 'A'));
      expect(gaps('XAV')[0]).toBeCloseTo(LETTER_GAP - ruleOf('A', 'V'), 10);
      expect(gaps('XVA')[0]).toBeCloseTo(LETTER_GAP - ruleOf('V', 'A'), 10);
    });
  });

  describe('when the letter gap is set by an option', () => {
    it('takes the rule from the gap written ([external-glyph-space=2]||XTa)', () => {
      expect(gaps('[external-glyph-space=2]||XTa')[0]).toBeCloseTo(2 - ruleOf('T', 'a'), 10);
      expect(gaps('[external-glyph-space=2]||XaT')[0]).toBeCloseTo(2, 10);
    });
  });

  describe('when a custom letter holds rules of its own', () => {
    it('applies its rule to the letter that follows it, not to the one before', () => {
      expect(gaps('LK_WIDE/Xa')[0]).toBeCloseTo(LETTER_GAP - 0.5, 10);
      expect(gaps('Xa/LK_WIDE')[0]).toBeCloseTo(LETTER_GAP, 10);
    });

    it('stands among built-in letters by the gap external-glyph-space sets, less its own rule', () => {
      expect(gaps('[external-glyph-space=1]||Xa/LK_WIDE/Xa')).toEqual([1, 1 - 0.5].map((gap) => expect.closeTo(gap, 10)));
    });

    it('stands among built-in letters wider by the letter-space written', () => {
      expect(gaps('[letter-space=0.5]||Xa/LK_WIDE/Xa'))
        .toEqual([LETTER_GAP + 0.5, LETTER_GAP + 0.5 - 0.5].map((gap) => expect.closeTo(gap, 10)));
    });

    it('leaves the plain gap before a letter named as something every object has', () => {
      // regression: a kerning table is a plain object, so asking it for
      // "constructor" answers with a function and the layout turns to NaN.
      expect(gaps('XT/LK_NAMED/Xa')).toEqual([LETTER_GAP, LETTER_GAP].map((gap) => expect.closeTo(gap, 10)));
    });
  });
});
