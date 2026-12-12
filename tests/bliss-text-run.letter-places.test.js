import { describe, it, expect, vi } from 'vitest';
import { layoutTextRun } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { alphabetData } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins where each letter stands inside a run that is drawn whole, by an app's
 * text drawer or by the device's own font: the `letters` of `layoutTextRun`
 * for such a run.
 *
 * Covers:
 * - A letter's start: the length of the text through it, less the length of
 *   the letter alone, so a pair the font kerns is seen.
 * - A letter's box: its own width less one cut at each end, never past where
 *   the next letter's box starts; the run's first box starts one cut in and
 *   its last ends one cut before the run does.
 * - A run written from right to left, counted from its right end.
 * - How far the run reaches beside its first and its last letter's box.
 * - What is asked of the drawer and of the measurer, and when.
 * - Lengths that cannot be had: the text before the letter, then even shares.
 * - The `width` of a letter drawn with a shape of its own.
 *
 * Does NOT cover:
 * - The letter spacing in a run the device's font draws, see
 *   `bliss-text-run.whole-run-letter-space.test.js`; a run a drawer draws
 *   takes none, which is pinned here.
 * - What a real font answers: the fonts here are rules. The three engines
 *   and a real font file were measured apart from the suite.
 * - The letters of a run of built-in shapes, see
 *   `bliss-text-run.letter-space.test.js`.
 * - The box of the run and what is drawn, see `bliss-text-run.test.js`.
 */

// The cut at each end of a letter's box: 136 font units, 356 to a grid unit.
const CUT = 136 / 356;

const SHIN = String.fromCodePoint(0x05E9);
const LAMED = String.fromCodePoint(0x05DC);
const VAV = String.fromCodePoint(0x05D5);
const MEM = String.fromCodePoint(0x05DD);
const SHALOM = SHIN + LAMED + VAV + MEM;

// A font by rule: every letter as wide as the table says, and the second
// letter of a pair it kerns standing that much nearer the first.
const WIDTHS = { Γ: 3, α: 2, ι: 1, ε: 2, [SHIN]: 3, [LAMED]: 2, [VAV]: 1, [MEM]: 2 };
const KERNED = { Γα: 0.5 };
const lengthOf = (text) => [...text].reduce((length, letter, index, all) =>
  length + WIDTHS[letter] - (KERNED[all[index - 1] + letter] ?? 0), 0);

const fontDrawer = () => vi.fn((text) => ({ path: `M0,-4h${lengthOf(text)}v4h${-lengthOf(text)}z`, advance: lengthOf(text) }));
// A drawer that draws the texts of a table, each as long as the table says.
const tableDrawer = (table) => (text) => (Object.hasOwn(table, text) ? { path: 'M0,-4h1v4h-1z', advance: table[text] } : null);
const fontMeasurer = (more = {}) => Object.assign(
  vi.fn((text) => ({ advance: lengthOf(text), inkLeft: 0, inkRight: lengthOf(text), ...more })),
  { advanceOf: vi.fn((text) => lengthOf(text)) },
);

const lettersOf = (text, env, letterSpace) => layoutTextRun(text, TEXT_EM_SIZE, env, letterSpace).letters;
const startsOf = (letters) => letters.map((entry) => entry.x);
const widthsOf = (letters) => letters.map((entry) => entry.width);
const close = (numbers) => numbers.map((number) => expect.closeTo(number, 10));

describe('layoutTextRun letter places', () => {
  describe('when a text drawer draws the whole run', () => {
    it('answers one entry for each letter, in reading order', () => {
      expect(lettersOf('Γαι', { drawer: fontDrawer() }).map((entry) => entry.letter)).toEqual(['Γ', 'α', 'ι']);
    });

    it('starts the first letter\'s box one cut after the run\'s origin', () => {
      expect(lettersOf('Γαι', { drawer: fontDrawer() })[0].x).toBeCloseTo(CUT, 10);
    });

    // pins the text through the letter less the letter alone: the text before
    // α is 3 long, and the pair is kerned by 0.5
    it('starts a letter where the font puts it after a pair it kerns', () => {
      expect(startsOf(lettersOf('Γαι', { drawer: fontDrawer() }))).toEqual(close([CUT, 2.5 + CUT, 4.5 + CUT]));
    });

    it('gives each letter its own width less a cut at each end', () => {
      expect(widthsOf(lettersOf('Γαι', { drawer: fontDrawer() }))).toEqual(close([3 - 2 * CUT, 2 - 2 * CUT, 1 - 2 * CUT]));
    });

    it('says how far the next letter\'s box starts from each, and the last letter\'s own width', () => {
      const letters = lettersOf('Γαι', { drawer: fontDrawer() });
      expect(letters.map((entry) => entry.advance)).toEqual(close([2.5, 2, 1 - 2 * CUT]));
    });

    it('ends the last letter\'s box one cut before the end of the run', () => {
      const layout = layoutTextRun('Γαι', TEXT_EM_SIZE, { drawer: fontDrawer() });
      const last = layout.letters[2];
      expect(last.x + last.width).toBeCloseTo(layout.advance - CUT, 10);
    });

    it('takes no letter spacing', () => {
      const drawer = fontDrawer();
      expect(lettersOf('Γαι', { drawer }, 0.5)).toEqual(lettersOf('Γαι', { drawer }));
    });

    it('scales the cut with the size of the run', () => {
      const letters = layoutTextRun('Γαι', TEXT_EM_SIZE / 2, { drawer: fontDrawer() }).letters;
      expect(letters[0].x).toBeCloseTo(CUT / 2, 10);
      expect(letters[2].width).toBeCloseTo(1 - CUT, 10);
    });

    it('answers one entry for a letter written with several code points', () => {
      const marked = `ε${String.fromCodePoint(0x0301)}`;
      const drawer = tableDrawer({ [`Γ${marked}`]: 5, Γ: 3, [marked]: 2 });
      expect(lettersOf(`Γ${marked}`, { drawer }).map((entry) => entry.letter)).toEqual(['Γ', marked]);
    });

    it('places a built-in letter of the run as any other', () => {
      const drawer = tableDrawer({ aΓ: 5, a: 2, Γ: 3 });
      expect(startsOf(lettersOf('aΓ', { drawer }))).toEqual(close([CUT, 2 + CUT]));
    });

    it('answers a no-break space as the space it is drawn as', () => {
      const nbsp = String.fromCodePoint(0xA0);
      const drawer = tableDrawer({ [`Γ${nbsp}`]: 5, Γ: 3, [nbsp]: 2 });
      expect(lettersOf(`Γ${nbsp}`, { drawer }).map((entry) => entry.letter)).toEqual(['Γ', ' ']);
    });
  });

  describe('when the drawer is asked', () => {
    it('asks for no part of the run until a letter\'s place is asked for', () => {
      const drawer = fontDrawer();
      const layout = layoutTextRun('Γαι', TEXT_EM_SIZE, { drawer });
      expect(layout.advance).toBe(5.5);
      expect(drawer).toHaveBeenCalledExactlyOnceWith('Γαι', TEXT_EM_SIZE);
    });

    it('asks for the text through each letter and for each letter alone, once', () => {
      const drawer = fontDrawer();
      const layout = layoutTextRun('Γαι', TEXT_EM_SIZE, { drawer });
      expect(layout.letters).toBe(layout.letters);
      expect(drawer.mock.calls.map(([text]) => text).sort()).toEqual(['Γ', 'Γα', 'Γαι', 'α', 'ι']);
      expect(drawer.mock.calls.every(([, size]) => size === TEXT_EM_SIZE)).toBe(true);
    });

    it('asks once for a letter that comes twice', () => {
      const drawer = fontDrawer();
      expect(layoutTextRun('αια', TEXT_EM_SIZE, { drawer }).letters).toHaveLength(3);
      expect(drawer.mock.calls.map(([text]) => text).sort()).toEqual(['α', 'αι', 'αια', 'ι']);
    });
  });

  describe('when a length cannot be had', () => {
    it('starts a letter where the text before it ends, where the letter alone has no length', () => {
      const drawer = tableDrawer({ Γαι: 5.5, Γ: 3, Γα: 4.5, ι: 1 });
      expect(startsOf(lettersOf('Γαι', { drawer }))).toEqual(close([CUT, 3 + CUT, 4.5 + CUT]));
    });

    it('starts a letter where the text before it ends, where the text through it has no length', () => {
      const drawer = tableDrawer({ Γαι: 5.5, Γ: 3, α: 2, ι: 1 });
      expect(startsOf(lettersOf('Γαι', { drawer }))).toEqual(close([CUT, 3 + CUT, 4.5 + CUT]));
    });

    // pins that a text before a letter that is no length long is still a
    // length: a first letter with no room (a mark) and a second with none alone
    it('starts a letter where a text of no length before it ends', () => {
      expect(startsOf(lettersOf('Γι', { drawer: tableDrawer({ Γι: 3, Γ: 0 }) }))).toEqual(close([CUT, CUT]));
    });

    it('gives a letter with no length of its own the room up to the next letter', () => {
      const drawer = tableDrawer({ Γαι: 5.5, Γ: 3, Γα: 4.5, ι: 1 });
      expect(lettersOf('Γαι', { drawer })[1].width).toBeCloseTo(1.5 - 2 * CUT, 10);
    });

    it('spreads the letters evenly over the run where no part has a length', () => {
      const letters = lettersOf('Γαι', { drawer: tableDrawer({ Γαι: 6 }) });
      expect(startsOf(letters)).toEqual(close([CUT, 2 + CUT, 4 + CUT]));
      expect(widthsOf(letters)).toEqual(close([2 - 2 * CUT, 2 - 2 * CUT, 2 - 2 * CUT]));
    });
  });

  // A letter of a joined script is drawn narrower in a word than alone, so
  // the text through it less the letter alone can lie before the letter that
  // precedes it.
  describe('when a letter takes less room in the run than alone', () => {
    const drawer = tableDrawer({ Γαι: 6, Γ: 2, Γα: 3.5, α: 4, ι: 2.5 });

    it('never starts a letter before the one that precedes it', () => {
      expect(startsOf(lettersOf('Γαι', { drawer }))).toEqual(close([CUT, CUT, 3.5 + CUT]));
    });

    it('ends a letter\'s box no later than where the next letter\'s starts', () => {
      const [first, second, third] = lettersOf('Γαι', { drawer });
      expect(first.width).toBe(0);
      expect(second.x + second.width).toBeLessThanOrEqual(third.x);
      expect(second.width).toBeCloseTo(4 - 2 * CUT, 10);
    });

    it('never starts a letter past the end of the run', () => {
      // the text through α is longer than the whole run: α and ι are left no
      // room, and their boxes start one cut before the run ends, as its last box ends
      const long = tableDrawer({ Γαι: 4, Γ: 2, Γα: 7, α: 2, ι: 1 });
      expect(startsOf(lettersOf('Γαι', { drawer: long }))).toEqual(close([CUT, 4 - CUT, 4 - CUT]));
    });

    it('ends the last letter\'s box one cut before the run ends, however wide the letter is alone', () => {
      const wide = tableDrawer({ Γα: 5, Γ: 3, α: 6 });
      const [, last] = lettersOf('Γα', { drawer: wide });
      expect(last.x + last.width).toBeCloseTo(5 - CUT, 10);
    });

    // pins that the boxes of a run end one cut before it does: a last letter
    // with no room of its own (a zero-width space) widens nothing
    it('starts the box of a last letter narrower than the two cuts no later than one cut before the run ends', () => {
      const thin = tableDrawer({ Γι: 3.5, Γ: 3, ι: 0.5 });
      const [, last] = lettersOf('Γι', { drawer: thin });
      expect([last.x, last.width]).toEqual(close([3.5 - CUT, 0]));
      const none = tableDrawer({ Γι: 3, Γ: 3, ι: 0 });
      expect(lettersOf('Γι', { drawer: none })[1].x).toBeCloseTo(3 - CUT, 10);
    });

    it('starts the box of a lone letter narrower than the two cuts one cut in', () => {
      expect(lettersOf('ι', { drawer: tableDrawer({ ι: 0.5 }) })[0].x).toBeCloseTo(CUT, 10);
    });

    it('answers no width under zero for a letter narrower than the two cuts', () => {
      const thin = tableDrawer({ Γι: 3.5, Γ: 3, ι: 0.5 });
      expect(lettersOf('Γι', { drawer: thin })[1].width).toBe(0);
    });
  });

  describe('when the run is written from right to left', () => {
    it('answers the letters in reading order', () => {
      expect(lettersOf(SHALOM, { drawer: fontDrawer() }).map((entry) => entry.letter)).toEqual([SHIN, LAMED, VAV, MEM]);
    });

    it('counts each letter\'s place from the right end of the run', () => {
      expect(startsOf(lettersOf(SHALOM, { drawer: fontDrawer() }))).toEqual(close([5 + CUT, 3 + CUT, 2 + CUT, CUT]));
    });

    it('keeps each letter\'s own width', () => {
      expect(widthsOf(lettersOf(SHALOM, { drawer: fontDrawer() }))).toEqual(close([3 - 2 * CUT, 2 - 2 * CUT, 1 - 2 * CUT, 2 - 2 * CUT]));
    });

    it('says how far to the left the next letter\'s box starts', () => {
      expect(lettersOf(SHALOM, { drawer: fontDrawer() }).map((entry) => entry.advance)).toEqual(close([-2, -1, -2, 2 - 2 * CUT]));
    });

    it('goes by the direction the measurer measured the run in', () => {
      const letters = lettersOf('Γαι', { measurer: fontMeasurer({ direction: 'rtl' }) });
      expect(startsOf(letters)).toEqual(close([2.5 + CUT, 1 + CUT, CUT]));
    });
  });

  describe('when asked how far the run reaches beside its first and last letter', () => {
    it('reaches no further than their boxes in a run written from left to right', () => {
      const layout = layoutTextRun('Γαι', TEXT_EM_SIZE, { drawer: fontDrawer() });
      expect([layout.lead, layout.trail]).toEqual(close([0, 0]));
    });

    // the first letter's box is the rightmost and the last one's the leftmost:
    // 5 lie between their left edges, 6 between their right edges
    it('reaches left of its first letter and right of its last in a run written from right to left', () => {
      const layout = layoutTextRun(SHALOM, TEXT_EM_SIZE, { drawer: fontDrawer() });
      expect([layout.lead, layout.trail]).toEqual(close([5, 6]));
    });

    it('answers the same for a run the device\'s font draws', () => {
      const layout = layoutTextRun(SHALOM, TEXT_EM_SIZE, { measurer: fontMeasurer({ direction: 'rtl' }) });
      expect([layout.lead, layout.trail]).toEqual(close([5, 6]));
    });

    it('asks for no part of the run until the reach is asked for', () => {
      const drawer = fontDrawer();
      const layout = layoutTextRun('Γαι', TEXT_EM_SIZE, { drawer });
      expect(drawer).toHaveBeenCalledTimes(1);
      expect(layout.trail).toBeCloseTo(0, 10);
      expect(drawer.mock.calls.length).toBeGreaterThan(1);
    });
  });

  describe('when the device\'s font draws the whole run', () => {
    it('places each letter by the lengths the measurer answers for parts of the run', () => {
      const letters = lettersOf('Γαι', { measurer: fontMeasurer() });
      expect(startsOf(letters)).toEqual(close([CUT, 2.5 + CUT, 4.5 + CUT]));
      expect(widthsOf(letters)).toEqual(close([3 - 2 * CUT, 2 - 2 * CUT, 1 - 2 * CUT]));
    });

    it('asks for each part at the run\'s size and in the run\'s direction', () => {
      const measurer = fontMeasurer({ direction: 'rtl' });
      expect(layoutTextRun('Γαι', 3, { measurer }).letters).toHaveLength(3);
      expect(measurer.advanceOf.mock.calls.map(([text]) => text).sort()).toEqual(['Γ', 'Γα', 'α', 'ι']);
      expect(measurer.advanceOf.mock.calls.every(([, size, direction]) => size === 3 && direction === 'rtl')).toBe(true);
    });

    it('scales the cut with the size of the run', () => {
      const letters = layoutTextRun('Γαι', TEXT_EM_SIZE / 2, { measurer: fontMeasurer() }).letters;
      expect(letters[0].x).toBeCloseTo(CUT / 2, 10);
      expect(letters[2].width).toBeCloseTo(1 - CUT, 10);
    });

    it('measures the run itself once', () => {
      const measurer = fontMeasurer();
      expect(layoutTextRun('Γαι', TEXT_EM_SIZE, { measurer }).letters).toHaveLength(3);
      expect(measurer).toHaveBeenCalledExactlyOnceWith('Γαι', TEXT_EM_SIZE);
    });

    it('asks for no length until a letter\'s place is asked for', () => {
      const measurer = fontMeasurer();
      expect(layoutTextRun('Γαι', TEXT_EM_SIZE, { measurer }).pieces).toHaveLength(1);
      expect(measurer.advanceOf).not.toHaveBeenCalled();
    });

    it('counts the letters of the run as written, whatever text the measurer measured', () => {
      const measurer = fontMeasurer({ text: 'Γα' });
      expect(lettersOf('Γαι', { measurer }).map((entry) => entry.letter)).toEqual(['Γ', 'α', 'ι']);
    });

    it('spreads the letters evenly where the measurer answers no length of a part', () => {
      const measurer = () => ({ advance: 6, inkLeft: 0.4, inkRight: 5.6 });
      expect(startsOf(lettersOf('Γαι', { measurer }))).toEqual(close([CUT, 2 + CUT, 4 + CUT]));
    });

    it('spreads the letters evenly where a length it answers is no number', () => {
      const measurer = Object.assign(() => ({ advance: 6, inkLeft: 0.4, inkRight: 5.6 }), { advanceOf: () => NaN });
      expect(startsOf(lettersOf('Γαι', { measurer }))).toEqual(close([CUT, 2 + CUT, 4 + CUT]));
    });
  });

  describe('when each letter is drawn with a shape of its own', () => {
    it('reports a built-in letter\'s box width', () => {
      expect(widthsOf(lettersOf('To'))).toEqual([alphabetData.XT.width, alphabetData.Xo.width]);
    });

    it('reports the width of the box drawn for a letter nothing can draw', () => {
      expect(lettersOf('aΓ')[1].width).toBe(2);
    });

    it('reports the widths at the size of the run', () => {
      expect(layoutTextRun('To', TEXT_EM_SIZE / 2).letters[0].width).toBeCloseTo(alphabetData.XT.width / 2, 10);
    });
  });
});
