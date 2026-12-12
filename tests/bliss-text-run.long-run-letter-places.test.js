import { describe, it, expect, vi } from 'vitest';
import { layoutTextRun } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';

/**
 * Pins where each letter stands inside a run of more than sixteen letters
 * that is drawn whole, and what placing it asks of whatever draws the run:
 * past the sixteenth letter, a letter is placed from a part of the run and
 * not from the whole text through it, so a long text costs by its length.
 *
 * Covers:
 * - The places are those the whole text through each letter would give, in
 *   a font that kerns pairs and in one whose letters join inside a word.
 * - What is asked for a letter past the sixteenth: the text from the last
 *   space before it, or the fifteen letters before it where no space is
 *   that near; never a part longer than sixteen letters.
 * - The first sixteen letters are asked for as in a short run.
 * - A part of a long run that has no length.
 * - The same for a run the device's font draws, also from right to left.
 *
 * Does NOT cover:
 * - A run of sixteen letters or fewer, a letter's box and every other rule
 *   of a letter's place, see `bliss-text-run.letter-places.test.js`.
 * - What a real font answers: the fonts here are rules. A real font file is
 *   in `BlissSVGBuilder.text-drawer-fontkit.test.js`; the three engines were
 *   measured apart from the suite.
 * - A word of a joining script longer than sixteen letters: its letters
 *   past the sixteenth are near their places and not at them.
 */

// The cut at each end of a letter's box: 136 font units, 356 to a grid unit.
const CUT = 136 / 356;
const NO_BREAK_SPACE = String.fromCharCode(0xA0);

const WIDTHS = { Γ: 3, α: 2, ι: 1, ' ': 1, [NO_BREAK_SPACE]: 1, ש: 3, ל: 2 };
const isSpace = (letter) => letter === ' ' || letter === NO_BREAK_SPACE;

// A font that kerns pairs: the second letter of a pair in the table stands
// that much nearer the first.
const KERNED = { Γα: 0.5, 'α ': 0.25, ' Γ': 0.25, ιι: 0.125 };
const kerned = (text) => [...text].reduce((length, letter, index, all) =>
  length + WIDTHS[letter] - (KERNED[all[index - 1] + letter] ?? 0), 0);

// A font whose letters join: a letter that follows a letter of its word is
// narrower than the same letter alone or first in a word.
const joined = (text) => [...text].reduce((length, letter, index, all) =>
  length + WIDTHS[letter] - (index > 0 && !isSpace(letter) && !isSpace(all[index - 1]) ? 0.75 : 0), 0);

const drawerOf = (lengthOf) => vi.fn((text) => ({ path: `M0,-4h${lengthOf(text)}v4h${-lengthOf(text)}z`, advance: lengthOf(text) }));
const measurerOf = (lengthOf, more = {}) => Object.assign(
  vi.fn((text) => ({ advance: lengthOf(text), inkLeft: 0, inkRight: lengthOf(text), ...more })),
  { advanceOf: vi.fn((text) => lengthOf(text)) },
);

const lettersIn = (text, env) => layoutTextRun(text, TEXT_EM_SIZE, env).letters;
// Where each letter is placed: its box starts one cut after that.
const placesOf = (letters) => letters.map((entry) => entry.x - CUT);
// The rule of a short run: the whole text through the letter, less the letter alone.
const byTheWholeText = (text, lengthOf) => [...text].map((letter, index) => lengthOf(text.slice(0, index + 1)) - lengthOf(letter));
const close = (numbers) => numbers.map((number) => expect.closeTo(number, 9));
// The parts of a run that were asked for: every text but the run and single letters.
const partsAsked = (asker, run) => asker.mock.calls.map(([text]) => text).filter((text) => text !== run && text.length > 1);

// 29 letters in six words.
const WORDS = 'Γαια Γαιι Γαια ιιαΓ Γαια Γαια';
// 18 letters and no space.
const UNSPACED = 'ΓαιαιιααιαιααιιαΓα';

describe('layoutTextRun long run letter places', () => {
  describe('when a text drawer draws a run of more than sixteen letters', () => {
    it('stands each letter where the whole text through it puts it, in a font that kerns pairs', () => {
      expect(placesOf(lettersIn(WORDS, { drawer: drawerOf(kerned) }))).toEqual(close(byTheWholeText(WORDS, kerned)));
    });

    it('stands each letter of a run with no space where the whole text through it puts it, in a font that kerns pairs', () => {
      expect(placesOf(lettersIn(UNSPACED, { drawer: drawerOf(kerned) }))).toEqual(close(byTheWholeText(UNSPACED, kerned)));
    });

    // a part that started inside a word would draw its first letter as the
    // first of a word, wider than it stands in the run
    it('stands each letter where the whole text through it puts it, in a font whose letters join inside a word', () => {
      expect(placesOf(lettersIn(WORDS, { drawer: drawerOf(joined) }))).toEqual(close(byTheWholeText(WORDS, joined)));
    });

    it('ends the last letter\'s box one cut before the end of the run', () => {
      const last = lettersIn(WORDS, { drawer: drawerOf(kerned) }).at(-1);
      expect(last.x + last.width).toBeCloseTo(kerned(WORDS) - CUT, 9);
    });

    it('answers one entry for each letter', () => {
      expect(lettersIn(WORDS, { drawer: drawerOf(kerned) }).map((entry) => entry.letter).join('')).toBe(WORDS);
    });
  });

  describe('when the drawer is asked about a run of more than sixteen letters', () => {
    it('asks for the text through each of the first sixteen letters from the start of the run', () => {
      const drawer = drawerOf(kerned);
      lettersIn(UNSPACED, { drawer });
      const throughFirstSixteen = Array.from({ length: 15 }, (_, index) => UNSPACED.slice(0, index + 2));
      expect(partsAsked(drawer, UNSPACED)).toEqual(expect.arrayContaining(throughFirstSixteen));
    });

    it('asks for a letter past the sixteenth with the fifteen letters before it, where no space is that near', () => {
      const drawer = drawerOf(kerned);
      lettersIn(UNSPACED, { drawer });
      expect(partsAsked(drawer, UNSPACED).filter((part) => !UNSPACED.startsWith(part)))
        .toEqual([UNSPACED.slice(1, 17), UNSPACED.slice(2, 18)]);
    });

    it('asks for no part longer than sixteen letters', () => {
      const run = `${UNSPACED}${UNSPACED} ${WORDS}`;
      const drawer = drawerOf(kerned);
      expect(lettersIn(run, { drawer })).toHaveLength(run.length);
      expect(Math.max(...partsAsked(drawer, run).map((part) => part.length))).toBe(16);
    });

    it('asks for a letter past the sixteenth from the last space before it', () => {
      const drawer = drawerOf(kerned);
      lettersIn(WORDS, { drawer });
      // the first sixteen letters end inside the fourth word
      expect(partsAsked(drawer, WORDS).filter((part) => !WORDS.startsWith(part)))
        .toEqual([' ιι', ' ιια', ' ιιαΓ', ' ιιαΓ ', ' Γ', ' Γα', ' Γαι', ' Γαια', ' Γαια ']);
    });

    it('asks from the nearer of two spaces that are near enough', () => {
      const run = 'αααααααααα ααα ααΓα';
      const drawer = drawerOf(kerned);
      lettersIn(run, { drawer });
      expect(partsAsked(drawer, run).filter((part) => !run.startsWith(part))).toEqual([' αα', ' ααΓ', ' ααΓα']);
    });

    it('asks from a space that is fifteen letters before the letter', () => {
      const run = `α ${UNSPACED.slice(0, 16)}`;
      const drawer = drawerOf(kerned);
      lettersIn(run, { drawer });
      // the seventeenth letter: the space and the fifteen letters after it
      expect(partsAsked(drawer, run)).toContain(run.slice(1, 17));
    });

    it('asks with the fifteen letters before the letter where the last space is sixteen before it', () => {
      const run = ` ${UNSPACED.slice(0, 17)}`;
      const drawer = drawerOf(kerned);
      lettersIn(run, { drawer });
      expect(partsAsked(drawer, run)).toContain(run.slice(1, 17));
      expect(partsAsked(drawer, run)).not.toContain(run.slice(0, 17));
    });

    it('takes a no-break space for a space', () => {
      const run = WORDS.replaceAll(' ', NO_BREAK_SPACE);
      const drawer = drawerOf(kerned);
      lettersIn(run, { drawer });
      expect(partsAsked(drawer, run)).toContain(`${NO_BREAK_SPACE}Γαια`);
      expect(Math.max(...partsAsked(drawer, run).filter((part) => !run.startsWith(part)).map((part) => part.length))).toBe(6);
    });

    it('asks for each part once', () => {
      const drawer = drawerOf(kerned);
      lettersIn(WORDS, { drawer });
      const asked = drawer.mock.calls.map(([text]) => text);
      expect(new Set(asked).size).toBe(asked.length);
    });

    it('asks for no part of the run until a letter\'s place is asked for', () => {
      const drawer = drawerOf(kerned);
      const layout = layoutTextRun(WORDS, TEXT_EM_SIZE, { drawer });
      expect(layout.advance).toBeCloseTo(kerned(WORDS), 9);
      expect(drawer).toHaveBeenCalledExactlyOnceWith(WORDS, TEXT_EM_SIZE);
    });
  });

  describe('when a part of a long run has no length', () => {
    // the part asked for the last letter: the fifteen letters before it and itself
    const withoutLastPart = (text) => (text === UNSPACED.slice(2, 18) ? null : { path: 'M0,-4h1v4h-1z', advance: kerned(text) });

    it('starts the letter where the text before it ends', () => {
      const places = placesOf(lettersIn(UNSPACED, { drawer: withoutLastPart }));
      expect(places[17]).toBeCloseTo(kerned(UNSPACED.slice(0, 17)), 9);
    });

    it('places the letters before it as in a run where every part has a length', () => {
      const places = placesOf(lettersIn(UNSPACED, { drawer: withoutLastPart }));
      expect(places.slice(0, 17)).toEqual(close(byTheWholeText(UNSPACED, kerned).slice(0, 17)));
    });
  });

  describe('when the device\'s font draws a run of more than sixteen letters', () => {
    it('places each letter by the lengths the measurer answers for parts of the run', () => {
      expect(placesOf(lettersIn(WORDS, { measurer: measurerOf(joined) }))).toEqual(close(byTheWholeText(WORDS, joined)));
    });

    it('asks the measurer for no part longer than sixteen letters', () => {
      const run = `${UNSPACED}${UNSPACED} ${WORDS}`;
      const measurer = measurerOf(kerned);
      expect(lettersIn(run, { measurer })).toHaveLength(run.length);
      expect(Math.max(...measurer.advanceOf.mock.calls.map(([text]) => text.length))).toBe(16);
    });

    it('asks for each part at the run\'s size and in the run\'s direction', () => {
      const measurer = measurerOf(kerned, { direction: 'rtl' });
      expect(layoutTextRun(WORDS, 3, { measurer }).letters).toHaveLength(WORDS.length);
      expect(measurer.advanceOf.mock.calls.every(([, size, direction]) => size === 3 && direction === 'rtl')).toBe(true);
    });

    it('counts each letter\'s place from the right end of a run written from right to left', () => {
      const run = 'שלל שלש לשל שלל שלש לשל';
      const letters = lettersIn(run, { measurer: measurerOf(joined, { direction: 'rtl' }) });
      const fromTheRight = letters.map((entry) => joined(run) - entry.x - entry.width - CUT);
      expect(fromTheRight).toEqual(close(byTheWholeText(run, joined)));
    });
  });
});
