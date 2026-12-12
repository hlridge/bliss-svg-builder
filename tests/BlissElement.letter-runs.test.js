import { describe, it, expect, vi } from 'vitest';
import { letterRunsOf } from '../src/lib/bliss-element.js';
import { TEXT_PART_CODE } from '../src/lib/bliss-constants.js';

/**
 * Pins how the letter characters of a word are read into runs
 * (`letterRunsOf`): neighbouring letters are one run, a run is always the
 * letters its text is read as, and reading a run costs by its length.
 *
 * Covers:
 * - Neighbouring letter characters as one run, ended by a character that is
 *   no letter and not by one that draws nothing.
 * - A letter that would join the one before it into one letter (a mark
 *   written apart, the second half of a flag) starting a run of its own.
 * - A letter joined to by the text read so far, not by the character as it
 *   was written: a half flag after a whole one, a whole flag after a half.
 * - What is read for each letter: the letter before it and itself, never
 *   the whole text of the run.
 *
 * Does NOT cover:
 * - What draws a run and where its letters stand, see
 *   `BlissSVGBuilder.font-run-letters.test.js`.
 * - Which characters are letters (a second base part, a refused text), see
 *   `BlissSVGBuilder.letter-characters.test.js`.
 */

const letter = (text) => ({ parts: [{ codeName: TEXT_PART_CODE, text }] });
const symbol = () => ({ parts: [{ codeName: 'B313' }] });
const nothing = () => ({ parts: [] });
const textsOf = (runs) => runs.map((run) => run.map(({ part }) => part.text));
const runsOfLetters = (texts) => textsOf(letterRunsOf(texts.map(letter)));

const ACUTE = '́';
// The two halves of a flag: each is a letter alone, the two together are one.
const S = String.fromCodePoint(0x1F1F8);
const E = String.fromCodePoint(0x1F1EA);

describe('BlissElement letter runs', () => {
  describe('when letter characters stand next to each other', () => {
    it('reads them as one run, in order', () => {
      expect(runsOfLetters(['K', 'a', 'r', 'l'])).toEqual([['K', 'a', 'r', 'l']]);
    });

    it('answers each letter with its character and the text that leads it', () => {
      const glyphs = [letter('K'), letter('a')];
      const [run] = letterRunsOf(glyphs);
      expect(run.map(({ glyph }) => glyph)).toEqual(glyphs);
      expect(run.map(({ part }) => part)).toEqual([glyphs[0].parts[0], glyphs[1].parts[0]]);
    });

    it('keeps a letter written with a mark of its own in the run', () => {
      expect(runsOfLetters(['K', `e${ACUTE}`, 'l'])).toEqual([['K', `e${ACUTE}`, 'l']]);
    });
  });

  describe('when a character that is no letter stands between letters', () => {
    it('ends the run there and keeps the letters after it together', () => {
      const glyphs = [letter('K'), letter('a'), symbol(), letter('r'), letter('l')];
      expect(textsOf(letterRunsOf(glyphs))).toEqual([['K', 'a'], ['r', 'l']]);
    });

    it('reads on through a character that draws nothing', () => {
      const glyphs = [letter('K'), nothing(), letter('a')];
      expect(textsOf(letterRunsOf(glyphs))).toEqual([['K', 'a']]);
    });

    it('answers no run for a word without letters', () => {
      expect(letterRunsOf([symbol(), nothing()])).toEqual([]);
    });
  });

  describe('when a letter would join the one before it into one letter', () => {
    it('starts a run of its own at a mark written apart from its base', () => {
      expect(runsOfLetters(['K', 'e', ACUTE])).toEqual([['K', 'e'], [ACUTE]]);
    });

    it('keeps the letters after such a mark in the mark\'s run', () => {
      expect(runsOfLetters(['K', 'a', ACUTE, 'r', 'l'])).toEqual([['K', 'a'], [ACUTE, 'r', 'l']]);
    });

    it('starts a run of its own at the second half of a flag', () => {
      expect(runsOfLetters([S, E])).toEqual([[S], [E]]);
    });

    it('keeps a half flag after a whole flag in the run, and starts a run at the half after it', () => {
      expect(runsOfLetters([S + E, S, E])).toEqual([[S + E, S], [E]]);
    });

    // pins that a letter is read with the last letter of the text so far, not
    // with the character before it as written: a half and a whole flag are
    // read as a whole and a half, and the next half joins that one
    it('starts a run at a half flag that joins the half the text before it ends with', () => {
      expect(runsOfLetters([S, E + S, E])).toEqual([[S, E + S], [E]]);
    });
  });

  describe('when a run is long', () => {
    it('reads each letter with the letter before it, never the whole text of the run', () => {
      const texts = Array.from({ length: 300 }, (_, index) => 'Karl'[index % 4]);
      const segment = vi.spyOn(Intl.Segmenter.prototype, 'segment');
      const runs = letterRunsOf(texts.map(letter));
      const longestRead = Math.max(...segment.mock.calls.map(([text]) => text.length));
      segment.mockRestore();
      expect(textsOf(runs)).toEqual([texts]);
      expect(longestRead).toBe(2);
    });
  });
});
