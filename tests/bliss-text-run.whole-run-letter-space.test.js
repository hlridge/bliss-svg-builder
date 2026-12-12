import { describe, it, expect, vi } from 'vitest';
import { layoutTextRun, textRunDeviceText } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { letterBoxCuts } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins what `layoutTextRun` does with a letter spacing in a run that is drawn
 * whole: in a run the device's font draws from left to right the layout adds
 * the spacing itself and the run is written letter by letter; the device is
 * asked for nothing with a spacing, and the app's text drawer takes none.
 *
 * Covers:
 * - A run the device's font draws from left to right: every letter stands
 *   where it stands with no spacing, plus the spacing for each letter before
 *   it; the run's length, ink edges and reach; what the measurer is asked.
 * - The piece of such a run: each letter with where it is written from, and
 *   the text element written from it.
 * - A spacing under zero, also by more than the letters are wide.
 * - What is not spaced: a spacing of 0, a run of one letter, a run written
 *   from right to left, a run laid out for a caption.
 * - A letter with no length of its own, a letter of several code points, a
 *   letter XML cannot hold.
 * - A run a text drawer draws: the same whatever the spacing.
 * - A stretch of a device run laid out alone.
 *
 * Does NOT cover:
 * - Where the letters of a run stand with no spacing, see
 *   `bliss-text-run.letter-places.test.js`.
 * - Letter spacing among built-in letters, see
 *   `bliss-text-run.letter-space.test.js`.
 * - How the text element writes its letters, see
 *   `bliss-text-measure.letter-spacing.test.js`. The measurer here is a fake.
 * - The option that carries the number, see
 *   `BlissSVGBuilder.font-run-letter-space.test.js`.
 */

const CUT = letterBoxCuts / 2;
const SHIN = String.fromCodePoint(0x05E9);
const LAMED = String.fromCodePoint(0x05DC);

// A font by rule: every letter as wide as the table says (1 where it says
// nothing), and the second letter of a pair it kerns standing that much
// nearer the first. It knows no letter spacing.
const WIDTHS = { Γ: 3, α: 2, ι: 1, [SHIN]: 3, [LAMED]: 2 };
const KERNED = { Γα: 0.5 };
const lengthOf = (text) => [...text].reduce((length, letter, index, all) =>
  length + (WIDTHS[letter] ?? 1) - (KERNED[all[index - 1] + letter] ?? 0), 0);

// A device that measures a run as its font makes it, the ink a quarter in
// from each end; `more` is what else it says of the run (its direction).
const fontMeasurer = (more = {}) => Object.assign(
  vi.fn((text) => ({ advance: lengthOf(text), inkLeft: 0.25, inkRight: lengthOf(text) - 0.25, ...more })),
  { advanceOf: vi.fn((text) => lengthOf(text)) },
);
const fontDrawer = () => (text) => ({ path: `M0,-4h${lengthOf(text)}v4h${-lengthOf(text)}z`, advance: lengthOf(text) });

// With no spacing the three letters start at 0, 2.5 and 4.5 (the pair Γα is
// kerned) and the run is 5.5 long.
const spaced = (letterSpace, { measurer = fontMeasurer(), text = 'Γαι', size = TEXT_EM_SIZE, ...env } = {}) =>
  layoutTextRun(text, size, { measurer, ...env }, letterSpace);
const startsOf = (layout) => layout.letters.map((entry) => entry.x);
const widthsOf = (layout) => layout.letters.map((entry) => entry.width);
const close = (numbers) => numbers.map((number) => expect.closeTo(number, 10));
const writtenFrom = (layout) => layout.pieces[0].letters.map((letter) => letter.x);
const elementOf = (layout) => textRunDeviceText(layout, 0, 0, { fill: '#000000' });

describe('layoutTextRun whole-run letter space', () => {
  describe('when the device\'s font draws the whole run from left to right', () => {
    it('asks the measurer for the run alone, with no spacing', () => {
      const measurer = fontMeasurer();
      spaced(0.5, { measurer });
      expect(measurer.mock.calls).toEqual([['Γαι', TEXT_EM_SIZE]]);
    });

    it('starts every letter the spacing further on for each letter before it', () => {
      expect(startsOf(spaced(0.5))).toEqual(close([CUT, 3 + CUT, 5.5 + CUT]));
    });

    it('narrows every gap by a negative spacing', () => {
      expect(startsOf(spaced(-0.2))).toEqual(close([CUT, 2.3 + CUT, 4.1 + CUT]));
    });

    it('takes the spacing at the size of the run', () => {
      expect(startsOf(spaced(0.5, { size: TEXT_EM_SIZE / 2 }))).toEqual(close([CUT / 2, 2.75 + CUT / 2, 5 + CUT / 2]));
    });

    it('keeps every letter\'s box as wide as it is with no spacing', () => {
      expect(widthsOf(spaced(0.5))).toEqual(close([3 - 2 * CUT, 2 - 2 * CUT, 1 - 2 * CUT]));
    });

    it('reports the way to the next letter with the spacing in it', () => {
      expect(spaced(0.5).letters.map((entry) => entry.advance)).toEqual(close([3, 2.5, 1 - 2 * CUT]));
    });

    it('makes the run longer by the spacing in every gap, and moves its right ink edge with the last letter', () => {
      const layout = spaced(0.5);
      expect([layout.advance, layout.inkLeft, layout.inkRight]).toEqual(close([6.5, 0.25, 6.25]));
    });

    it('ends the last letter\'s box one cut before the end of the spaced run', () => {
      const layout = spaced(0.5);
      const last = layout.letters.at(-1);
      expect(last.x + last.width).toBeCloseTo(layout.advance - CUT, 10);
    });

    it('asks for every part of the run with no spacing', () => {
      const measurer = fontMeasurer();
      spaced(0.5, { measurer }).letters;
      expect(measurer.advanceOf.mock.calls.map(([part]) => part).sort()).toEqual(['Γ', 'Γα', 'α', 'ι']);
      expect(measurer.advanceOf.mock.calls.every((call) =>
        call.length === 3 && call[1] === TEXT_EM_SIZE && call[2] === 'ltr')).toBe(true);
    });

    it('holds every letter on the piece with where it is written from, and the spaced length', () => {
      expect(spaced(0.5).pieces).toEqual([{
        kind: 'device', text: 'Γαι', x: 0, length: expect.closeTo(6.5, 10), size: TEXT_EM_SIZE, lang: '', direction: 'ltr',
        letters: [{ text: 'Γ', x: 0 }, { text: 'α', x: expect.closeTo(3, 10) }, { text: 'ι', x: expect.closeTo(5.5, 10) }],
      }]);
    });

    it('writes the text element with one tspan a letter and no letter spacing', () => {
      const element = elementOf(spaced(0.5));
      expect(element).toContain('><tspan x="0">Γ</tspan><tspan x="3">α</tspan><tspan x="5.5">ι</tspan></text>');
      expect(element).toContain(';letter-spacing:0;');
    });

    // pins the reach as that of the run with no spacing: taken over the
    // spaced boxes, the last letter would lie 15.5 left of the first
    it('reaches no further beside its first and last letter than with no spacing', () => {
      const layout = spaced(-10);
      expect([layout.lead, layout.trail]).toEqual(close([0, 0]));
    });

    // a font that makes Γ alone longer than the run: Γ's box ends 0.664 past
    // the box of the last letter, with a spacing as without
    it('keeps a reach past its last letter that the run has with no spacing', () => {
      const lengths = { Γι: 5, Γ: 6, ι: 0.1 };
      const measurer = Object.assign(() => ({ advance: 5, inkLeft: 0, inkRight: 5 }), { advanceOf: (part) => lengths[part] });
      expect(spaced(0, { measurer, text: 'Γι' }).trail).toBeCloseTo(2 * CUT - 0.1, 10);
      expect(spaced(0.5, { measurer, text: 'Γι' }).trail).toBeCloseTo(2 * CUT - 0.1, 10);
    });
  });

  describe('when the spacing is under zero', () => {
    it.each([[-1.2], [-1.3], [-1.5], [-3], [-5], [-10]])('moves every letter by %s for each letter before it, and loses none', (spacing) => {
      const layout = spaced(spacing);
      expect(layout.letters.map((entry) => entry.letter)).toEqual(['Γ', 'α', 'ι']);
      expect(startsOf(layout)).toEqual(close([CUT, 2.5 + spacing + CUT, 4.5 + 2 * spacing + CUT]));
      expect(widthsOf(layout)).toEqual(close([3 - 2 * CUT, 2 - 2 * CUT, 1 - 2 * CUT]));
      expect(writtenFrom(layout)).toEqual(close([0, 2.5 + spacing, 4.5 + 2 * spacing]));
      expect(layout.advance).toBeCloseTo(5.5 + 2 * spacing, 10);
    });
  });

  describe('when nothing is to be spaced', () => {
    const PLAIN_PIECE = { kind: 'device', text: 'Γαι', x: 0, length: 5.5, size: TEXT_EM_SIZE, lang: '', direction: 'ltr' };

    it('writes the run as one text, with no tspan, for a spacing of 0', () => {
      const layout = spaced(0);
      expect(layout.pieces).toEqual([PLAIN_PIECE]);
      expect(elementOf(layout)).toContain('>Γαι</text>');
      expect(startsOf(layout)).toEqual(close([CUT, 2.5 + CUT, 4.5 + CUT]));
    });

    it('writes a run of one letter as with no spacing', () => {
      const layout = spaced(0.5, { text: 'ι' });
      expect(layout.pieces).toEqual([{ ...PLAIN_PIECE, text: 'ι', length: 1 }]);
      expect(layout.advance).toBe(1);
    });

    it('lays out a run written from right to left as with no spacing', () => {
      const layout = spaced(0.5, { measurer: fontMeasurer({ direction: 'rtl' }), text: SHIN + LAMED });
      const plain = spaced(0, { measurer: fontMeasurer({ direction: 'rtl' }), text: SHIN + LAMED });
      expect(layout.pieces).toEqual([{ ...PLAIN_PIECE, text: SHIN + LAMED, length: 5, direction: 'rtl' }]);
      expect(layout.letters).toEqual(plain.letters);
      expect([layout.advance, layout.inkRight]).toEqual([5, 4.75]);
    });

    // a caption's letter spacing is a rule for the boxes of built-in letters
    it('keeps the font\'s own spacing where the device is said to keep its own', () => {
      const layout = spaced(0.5, { deviceOwnSpacing: true });
      expect(layout.pieces).toEqual([PLAIN_PIECE]);
      expect(startsOf(layout)).toEqual(close([CUT, 2.5 + CUT, 4.5 + CUT]));
      expect(layout.advance).toBe(5.5);
    });
  });

  describe('when a letter of a spaced run has no length of its own', () => {
    // α alone cannot be measured: it starts where Γ ends (3, the kerning of
    // the pair unseen) and the spacing after that
    it('starts it the spacing after where the text before it ends', () => {
      const measurer = fontMeasurer();
      measurer.advanceOf.mockImplementation((text) => (text === 'α' ? null : lengthOf(text)));
      expect(startsOf(spaced(0.5, { measurer }))).toEqual(close([CUT, 3.5 + CUT, 5.5 + CUT]));
    });
  });

  describe('when a letter of a spaced run is more than one plain character', () => {
    it('holds a letter and a mark written apart from it as one letter', () => {
      const accented = `ε${String.fromCodePoint(0x301)}`;
      const layout = spaced(0.5, { text: `${accented}λ` });
      expect(layout.pieces[0].letters).toEqual([{ text: accented, x: 0 }, { text: 'λ', x: expect.closeTo(2.5, 10) }]);
    });

    it('holds a letter XML cannot carry as the replacement character', () => {
      const layout = spaced(0.5, { text: `λ${String.fromCodePoint(0x1)}μ` });
      expect(layout.pieces[0].letters.map((letter) => letter.text)).toEqual(['λ', String.fromCodePoint(0xFFFD), 'μ']);
    });
  });

  describe('when a text drawer draws the whole run', () => {
    it('lays the run out the same whatever the letter spacing', () => {
      const drawn = (letterSpace) => layoutTextRun('Γαι', TEXT_EM_SIZE, { drawer: fontDrawer() }, letterSpace);
      expect(drawn(0.5).letters).toEqual(drawn(0).letters);
      expect(drawn(0.5).pieces).toEqual(drawn(0).pieces);
      expect(drawn(0.5).advance).toBe(drawn(0).advance);
    });
  });

  describe('when a stretch of a run the device draws is laid out alone', () => {
    it('measures the stretch alone and stands its own letters the spacing apart', () => {
      const measurer = fontMeasurer();
      const layout = layoutTextRun('αι', TEXT_EM_SIZE, { measurer }, 0.5, 'device');
      expect(measurer.mock.calls).toEqual([['αι', TEXT_EM_SIZE]]);
      expect(startsOf(layout)).toEqual(close([CUT, 2.5 + CUT]));
      expect(writtenFrom(layout)).toEqual(close([0, 2.5]));
    });
  });
});
