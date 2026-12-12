import { describe, it, expect, vi } from 'vitest';
import { layoutTextRun, textRunDeviceText } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { letterBoxCuts } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins what `layoutTextRun` does with a letter spacing in a run that is drawn
 * whole: the device's font carries it, the app's text drawer does not.
 *
 * Covers:
 * - A run the device's font draws: the measurer is asked with the spacing at
 *   the run's size, every letter stands the spacing further on than the one
 *   before it, the piece holds the spacing its text element is written with.
 * - A measurer that measured with no spacing (a run from right to left, a
 *   canvas that does not space): the run is laid out and written unspaced.
 * - A letter with no length of its own in a spaced run.
 * - A run a text drawer draws: the same whatever the spacing.
 * - A stretch of a device run laid out alone.
 *
 * Does NOT cover:
 * - Where the letters of a run stand with no spacing, see
 *   `bliss-text-run.letter-places.test.js`.
 * - Letter spacing among built-in letters, see
 *   `bliss-text-run.letter-space.test.js`.
 * - The canvas the device measures a spaced run on, see
 *   `bliss-text-measure.letter-spacing.test.js`. The measurer here is a fake.
 * - The option that carries the number, see
 *   `BlissSVGBuilder.font-run-letter-space.test.js`.
 */

const CUT = letterBoxCuts / 2;

// A font by rule: every letter as wide as the table says, the second letter
// of a pair it kerns standing that much nearer the first, and a letter
// spacing between every two letters.
const WIDTHS = { Γ: 3, α: 2, ι: 1 };
const KERNED = { Γα: 0.5 };
const lengthOf = (text, spacing = 0) => [...text].reduce((length, letter, index, all) =>
  length + WIDTHS[letter] - (KERNED[all[index - 1] + letter] ?? 0) + (index > 0 ? spacing : 0), 0);

// A device that measures with the spacing it is asked for and says so.
const spacingMeasurer = () => Object.assign(
  vi.fn((text, size, spacing = 0) => ({ advance: lengthOf(text, spacing), inkLeft: 0, inkRight: lengthOf(text, spacing), spacing })),
  { advanceOf: vi.fn((text, size, direction, spacing = 0) => lengthOf(text, spacing)) },
);
// A device that measures with no spacing whatever it is asked for, as for a
// run written from right to left; `answer` is what it says of the spacing.
const unspacedMeasurer = (answer = {}) => Object.assign(
  vi.fn((text) => ({ advance: lengthOf(text), inkLeft: 0, inkRight: lengthOf(text), ...answer })),
  { advanceOf: vi.fn((text) => lengthOf(text)) },
);
const fontDrawer = () => (text) => ({ path: `M0,-4h${lengthOf(text)}v4h${-lengthOf(text)}z`, advance: lengthOf(text) });

const spaced = (measurer, letterSpace, size = TEXT_EM_SIZE) => layoutTextRun('Γαι', size, { measurer }, letterSpace);
const startsOf = (layout) => layout.letters.map((entry) => entry.x);
const widthsOf = (layout) => layout.letters.map((entry) => entry.width);
const close = (numbers) => numbers.map((number) => expect.closeTo(number, 10));
const elementOf = (layout) => textRunDeviceText(layout, 0, 0, { fill: '#000000' });

describe('layoutTextRun whole-run letter space', () => {
  describe('when the device\'s font draws the whole run', () => {
    it('asks the measurer for the run with the letter spacing', () => {
      const measurer = spacingMeasurer();
      spaced(measurer, 0.5);
      expect(measurer.mock.calls).toEqual([['Γαι', TEXT_EM_SIZE, 0.5]]);
    });

    it('asks with the spacing at the size of the run', () => {
      const measurer = spacingMeasurer();
      spaced(measurer, 0.5, TEXT_EM_SIZE / 2);
      expect(measurer.mock.calls).toEqual([['Γαι', TEXT_EM_SIZE / 2, 0.25]]);
    });

    // with no spacing the three start at 0, 2.5 and 4.5 (the pair Γα is kerned)
    it('starts every letter the spacing further on than the one before it', () => {
      expect(startsOf(spaced(spacingMeasurer(), 0.5))).toEqual(close([CUT, 3 + CUT, 5.5 + CUT]));
    });

    it('narrows every gap by a negative spacing', () => {
      expect(startsOf(spaced(spacingMeasurer(), -0.2))).toEqual(close([CUT, 2.3 + CUT, 4.1 + CUT]));
    });

    it('keeps every letter\'s box as wide as it is with no spacing', () => {
      expect(widthsOf(spaced(spacingMeasurer(), 0.5))).toEqual(close(widthsOf(spaced(spacingMeasurer(), 0))));
    });

    it('reports the way to the next letter with the spacing in it', () => {
      expect(spaced(spacingMeasurer(), 0.5).letters.map((entry) => entry.advance))
        .toEqual(close([3, 2.5, 1 - 2 * CUT]));
    });

    it('ends the last letter\'s box one cut before the end of the spaced run', () => {
      const layout = spaced(spacingMeasurer(), 0.5);
      const last = layout.letters.at(-1);
      expect(layout.advance).toBeCloseTo(6.5, 10);
      expect(last.x + last.width).toBeCloseTo(6.5 - CUT, 10);
    });

    it('asks for every part of the run with the spacing the measurer answered', () => {
      const measurer = spacingMeasurer();
      spaced(measurer, 0.5).letters;
      expect(measurer.advanceOf.mock.calls.length).toBeGreaterThan(0);
      expect(measurer.advanceOf.mock.calls.every(([, size, direction, spacing]) =>
        size === TEXT_EM_SIZE && direction === 'ltr' && spacing === 0.5)).toBe(true);
    });

    it('holds the spacing on the piece, which its text element is written with', () => {
      const layout = spaced(spacingMeasurer(), 0.5);
      expect(layout.pieces).toEqual([expect.objectContaining({ kind: 'device', text: 'Γαι', spacing: 0.5 })]);
      expect(elementOf(layout)).toContain(';letter-spacing:0.5px;');
    });
  });

  describe('when the measurer measured the run with no spacing', () => {
    it.each([
      ['answers a spacing of 0', { spacing: 0 }],
      ['answers nothing of a spacing', {}],
    ])('lays the run out as with no letter spacing where it %s', (_, answer) => {
      const layout = spaced(unspacedMeasurer(answer), 0.5);
      const plain = spaced(unspacedMeasurer(answer), 0);
      expect(layout.letters).toEqual(plain.letters);
      expect(layout.pieces).toEqual(plain.pieces);
      expect(layout.pieces[0]).not.toHaveProperty('spacing');
    });

    it('writes the text element with a letter spacing of 0', () => {
      expect(elementOf(spaced(unspacedMeasurer({ spacing: 0 }), 0.5))).toContain(';letter-spacing:0;');
    });

    it('asks for every part of the run with no spacing', () => {
      const measurer = unspacedMeasurer({ spacing: 0 });
      spaced(measurer, 0.5).letters;
      expect(measurer.advanceOf.mock.calls.length).toBeGreaterThan(0);
      expect(measurer.advanceOf.mock.calls.every(([, , , spacing]) => spacing === 0)).toBe(true);
    });
  });

  describe('when a letter of a spaced run has no length of its own', () => {
    // α alone cannot be measured: it starts where Γ ends (3, the kerning of
    // the pair unseen) and the spacing after that
    it('starts it the spacing after where the text before it ends', () => {
      const measurer = spacingMeasurer();
      measurer.advanceOf.mockImplementation((text, size, direction, spacing = 0) => (text === 'α' ? null : lengthOf(text, spacing)));
      expect(startsOf(spaced(measurer, 0.5))).toEqual(close([CUT, 3.5 + CUT, 5.5 + CUT]));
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
    it('measures the stretch with the letter spacing too', () => {
      const measurer = spacingMeasurer();
      const layout = layoutTextRun('αι', TEXT_EM_SIZE, { measurer }, 0.5, 'device');
      expect(measurer.mock.calls).toEqual([['αι', TEXT_EM_SIZE, 0.5]]);
      expect(startsOf(layout)).toEqual(close([CUT, 2.5 + CUT]));
    });
  });
});
