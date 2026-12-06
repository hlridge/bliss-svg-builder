import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { fitsShortForm } from '../src/lib/bliss-text-scanner.js';
import { SEED } from './utils/property-arbitraries.js';

/**
 * Pins that every save of a text of built-in letters reads back as the same
 * tree and the same picture, for GENERATED texts and letters. This file uses
 * property-based testing (fast-check); a fixed seed and fixed run counts make
 * it a deterministic gate, and a failure prints a shrunk counterexample.
 *
 * Covers:
 * - Any text of built-in letters that has a spelling: both string saves and
 *   the JSON read back to the same `toJSON()` and the same `svgCode`, and a
 *   save read back saves as the same text again.
 * - The same for letters written one by one, each with what a letter can
 *   hold of its own (a bracket, a part bracket, a position, a kerning
 *   marker, a head mark, a further part), which is where the save decides
 *   which letters are written as one text.
 * - A composition object holding the whole text in one part: the tree and the
 *   picture of the text written in a string.
 *
 * Does NOT cover:
 * - Which letters a save writes as one text, see
 *   `BlissSVGBuilder.text-letter-saves.test.js`.
 * - Texts with a letter that has no built-in shape, which stay one character
 *   until a font's run is read as letters, see
 *   `BlissSVGBuilder.caption-saves.property.test.js`.
 * - The scanner's own laws, see `bliss-text-scanner.property.test.js`.
 */

const SAVE_RUNS = 1000;

// Built-in letters, the marks of the grammar among them, and the pairs that
// a reader takes for one letter when they meet (a line break of two marks,
// an e and its accent).
const letterArb = fc.constantFrom(
  'a', 'b', 'K', 'T', 'V', '1', ' ', "'", '.', ',', '-', 'é', 'é', '\t', '\n', '\r',
  '!', '/', ';', '^', ':', '{', '}', '|', '[', ']', '>', '=', '"',
);
const textArb = fc.array(letterArb, { minLength: 1, maxLength: 10 }).map((letters) => letters.join(''));

// What a letter written alone can hold: before its text, after it, and as
// a slot of its own before it.
const holdingArb = fc.constantFrom(
  ['', ''], ['', ''], ['', ''], ['[color=red]', ''], ['[color=red]>', ''], ['[y=3]', ''], ['[x=2]', ''],
  ['', ':,3'], ['', ':2'], ['', ':2,3'], ['', ';B81'], ['RK:-1/', ''], ['AK:3/', ''],
);
const lettersApartArb = fc.tuple(
  fc.array(fc.tuple(letterArb, holdingArb), { minLength: 1, maxLength: 8 }),
  fc.option(fc.nat(7)),
).map(([letters, head]) => letters
  .map(([letter, [before, after]], index) => `${before}!${letter}!${after}${head === index ? '^' : ''}`)
  .join('/'));

const shown = (builder) => [builder.toJSON(), builder.svgCode];

const expectSavesToReadBack = (builder) => {
  for (const saved of [builder.toString(), builder.toString({ preserve: true })]) {
    const reloaded = new BlissSVGBuilder(saved);
    expect(shown(reloaded), saved).toEqual(shown(builder));
    expect(reloaded.toString(), saved).toBe(builder.toString());
  }
  expect(shown(new BlissSVGBuilder(builder.toJSON()))).toEqual(shown(builder));
};

describe('BlissSVGBuilder text letter saves laws', { tags: ['@property'] }, () => {
  describe('when any text of built-in letters is written', () => {
    it('reads every save back as the same tree and the same picture', () => {
      fc.assert(fc.property(textArb, (text) => {
        fc.pre(fitsShortForm('text', text));
        expectSavesToReadBack(new BlissSVGBuilder(`B313/!${text}!`));
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });

    it('saves it as it was written', () => {
      fc.assert(fc.property(textArb, (text) => {
        fc.pre(fitsShortForm('text', text));
        expect(new BlissSVGBuilder(`!${text}!`).toString()).toBe(`!${text}!`);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });
  });

  describe('when letters are written one by one', () => {
    it('reads every save back as the same tree and the same picture', () => {
      fc.assert(fc.property(lettersApartArb, (input) => {
        expectSavesToReadBack(new BlissSVGBuilder(input));
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });
  });

  describe('when a composition object holds the whole text in one part', () => {
    it('reads it as the text written in a string', () => {
      fc.assert(fc.property(textArb, (text) => {
        fc.pre(fitsShortForm('text', text));
        const fromObject = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text }] }] }] });
        expect(shown(fromObject)).toEqual(shown(new BlissSVGBuilder(`!${text}!`)));
        expect(fromObject.toString()).toBe(`!${text}!`);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });
  });
});
