import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { textSpellingOf } from '../src/lib/bliss-x-spelling.js';
import { scanRegions } from '../src/lib/bliss-text-scanner.js';
import { SEED } from './utils/property-arbitraries.js';

/**
 * Pins the laws of `textSpellingOf` over GENERATED strings. This file uses
 * property-based testing (fast-check); a fixed seed and fixed run counts make
 * it a deterministic gate, and a failure prints a shrunk counterexample.
 *
 * Covers:
 * - What the function writes is read as it was meant: the option brackets and
 *   caption blocks of the input come back unchanged, and every inline text of
 *   the result is a text of the input or the letters of an X run. So no text
 *   the function writes closes a `!` of the input, and none is swallowed.
 * - The function applied to its own result changes nothing more.
 *
 * Does NOT cover:
 * - The written examples of every rule, see `bliss-x-spelling.test.js`.
 * - That the X spelling and its text spelling draw the same, see
 *   `BlissSVGBuilder.letter-spellings.test.js`.
 */

const RUNS = 5000;

// Pieces of code and the marks that part them, so that X runs, texts and
// stray marks meet often: single characters alone seldom spell a run.
const pieceArb = fc.constantFrom(
  'Xa', 'XKa', 'Xλ', 'Xa-K', 'Xa', 'XKa', '!', '!a', 'a!', '!a!', '!Xa!', 'B313', 'a', '[x=1]', '[t=Xa]', '{hi}', '{Xa}', '>', '^', ':1,2', ' ', '',
);
const partingArb = fc.constantFrom('/', '/', '/', '//', ';', ';;', '|', '||', '');
const writtenArb = fc.array(fc.tuple(pieceArb, partingArb), { maxLength: 7 })
  .map((pairs) => pairs.map(([piece, parting]) => piece + parting).join(''));

// The letters of an X run, as the function writes them between two marks.
const RUN_LETTERS = /^[\p{L}-]+$/u;

const regionsOf = (written) => scanRegions(written).map(({ kind, content }) => [kind, content]);
const notTexts = (written) => regionsOf(written).filter(([kind]) => kind !== 'text');
const textsNotOfRuns = (written) => regionsOf(written)
  .filter(([kind, content]) => kind === 'text' && !RUN_LETTERS.test(content));

describe('textSpellingOf laws', { tags: ['@property'] }, () => {
  describe('when any string is written in its text spelling', () => {
    it('keeps every bracket, caption and text of the input, and adds only texts of run letters', () => {
      fc.assert(fc.property(writtenArb, (written) => {
        const spelling = textSpellingOf(written);
        expect(notTexts(spelling)).toEqual(notTexts(written));
        expect(textsNotOfRuns(spelling)).toEqual(textsNotOfRuns(written));
      }), { seed: SEED, numRuns: RUNS });
    });

    it('changes nothing more when applied to its own result', () => {
      fc.assert(fc.property(writtenArb, (written) => {
        const spelling = textSpellingOf(written);
        expect(textSpellingOf(spelling)).toBe(spelling);
      }), { seed: SEED, numRuns: RUNS });
    });
  });
});
