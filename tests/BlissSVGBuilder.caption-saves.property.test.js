import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { fitsShortForm } from '../src/lib/bliss-text-scanner.js';
import { SEED } from './utils/property-arbitraries.js';

/**
 * Pins that both saves read back to the composition they were written from,
 * for GENERATED caption and inline texts. This file uses property-based
 * testing (fast-check); a fixed seed and fixed run counts make it a
 * deterministic gate, and a failure prints a shrunk counterexample.
 *
 * Covers:
 * - Any caption text set from a program on a word: the default save and the
 *   save that keeps names each read back to the same `toJSON()`.
 * - The same for the caption of the whole line.
 * - The same for any inline text that has a spelling.
 * - A save read back saves as the same text again.
 *
 * Does NOT cover:
 * - Which spelling a save picks for a given caption, see
 *   `BlissSVGBuilder.caption-saves.test.js`.
 * - The scanner's own laws, see `bliss-text-scanner.property.test.js`.
 * - A caption after a word that leaves an inline text unclosed (an unknown
 *   code starting with `!`), see `bliss-text-scanner.rules.test.js`.
 */

const SAVE_RUNS = 1000;

const textArb = fc.array(
  fc.constantFrom('{', '}', '!', '/', ';', '^', ':', '|', '[', ']', '"', "'", '=', '>', 'a', 'b', ' ', '\n'),
  { maxLength: 12 },
).map((characters) => characters.join(''));

const saves = (builder) => [builder.toString(), builder.toString({ preserve: true })];

const expectSavesToReadBack = (builder) => {
  for (const saved of saves(builder)) {
    const reloaded = new BlissSVGBuilder(saved);
    expect(reloaded.toJSON(), saved).toEqual(builder.toJSON());
    expect(reloaded.toString(), saved).toBe(builder.toString());
  }
};

describe('BlissSVGBuilder caption saves laws', { tags: ['@property'] }, () => {
  describe('when any caption text is set on a word', () => {
    it('reads both saves back to the composition they were written from', () => {
      fc.assert(fc.property(textArb, (caption) => {
        const builder = new BlissSVGBuilder('B313//B291');
        builder.group(0).setOptions({ caption });
        expectSavesToReadBack(builder);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });

    it('reads both saves back where the word has other options, a count and a word-level indicator', () => {
      fc.assert(fc.property(textArb, (caption) => {
        const builder = new BlissSVGBuilder('[color=red;caption-span=2]|B313/B291^;;B86//B513');
        builder.group(0).setOptions({ caption });
        expectSavesToReadBack(builder);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });
  });

  describe('when any caption text is set for the whole line', () => {
    it('reads both saves back to the composition they were written from', () => {
      fc.assert(fc.property(textArb, (caption) => {
        const builder = new BlissSVGBuilder('B313//B291');
        builder.setOptions({ caption });
        expectSavesToReadBack(builder);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });
  });

  describe('when any inline text that has a spelling is stored', () => {
    it('reads both saves back to the composition they were written from', () => {
      fc.assert(fc.property(textArb, textArb, (text, caption) => {
        fc.pre(fitsShortForm('text', text));
        const builder = new BlissSVGBuilder({
          groups: [{ options: { caption }, glyphs: [{ codeName: 'B513', parts: [{ codeName: 'B513' }] }, { parts: [{ text }] }] }],
        });
        expect(builder.warnings.filter((warning) => warning.code !== 'UNSUPPORTED_LINE_BREAK')).toEqual([]);
        expectSavesToReadBack(builder);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });
  });
});
