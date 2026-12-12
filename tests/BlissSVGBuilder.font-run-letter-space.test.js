import { describe, it, expect, vi, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { deviceTextElement } from '../src/lib/bliss-text-measure.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { letterBoxCuts } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins what the option `letter-space` does to a text that a font draws as
 * one run: the device's font carries it as the letter spacing of the text
 * element, and a run the app's text drawer draws does not take it.
 *
 * Covers:
 * - A text the device draws: where its letters stand, the element written,
 *   what stands after it, a negative number, `default` and 0.
 * - The same picture from the bracket, the options argument, the older name
 *   `external-glyph-space` and the X spelling of the text.
 * - A letter drawn apart inside a spaced run.
 * - A text the app's text drawer draws: unchanged by the option.
 * - A caption the device draws: unchanged by the option.
 * - The save.
 *
 * Does NOT cover:
 * - The option among built-in letters, its values and its refusals, see
 *   `BlissSVGBuilder.letter-space.test.js`.
 * - How the run routine places the letters of a spaced run, see
 *   `bliss-text-run.whole-run-letter-space.test.js`.
 * - The canvas a spaced run is measured on, a run from right to left and a
 *   canvas that does not space, see
 *   `bliss-text-measure.letter-spacing.test.js`. The device here is a fake.
 * - Real browsers, see `tests/browser/`.
 */

const device = vi.hoisted(() => ({ measurer: null }));
vi.mock('../src/lib/bliss-text-measure.js', async (importOriginal) => ({
  ...(await importOriginal()),
  deviceRunMeasurer: () => device.measurer,
}));

const CUT = letterBoxCuts / 2;
const ROOM = 2;
const BOX = ROOM - letterBoxCuts;

// A font that gives every letter a room of 2, with the letter spacing it is
// asked for between every two letters.
const lengthOf = (text, spacing = 0) => [...text].length * ROOM + ([...text].length - 1) * spacing;
const spacingDevice = () => Object.assign(
  vi.fn((run, size, spacing = 0) => ({
    text: run, lang: 'el', direction: 'ltr', trusted: true, spacing,
    advance: lengthOf(run, spacing), inkLeft: 0.25, inkRight: lengthOf(run, spacing) - 0.25,
  })),
  { advanceOf: vi.fn((part, size, direction, spacing = 0) => lengthOf(part, spacing)) },
);
// A text drawer of the same font: every letter a bar 1.5 wide, 0.25 into its room.
const barDrawer = (text) => ({
  path: [...text].map((_, index) => `M${index * ROOM + 0.25},0h1.5v-4h-1.5z`).join(''),
  advance: [...text].length * ROOM,
});

const measured = (input, options) => {
  device.measurer = spacingDevice();
  return new BlissSVGBuilder(input, options);
};
const charactersOf = (builder) => builder.elements.children[0].children;
const startsOf = (builder) => charactersOf(builder).map((character) => character.x);
const widthsOf = (builder) => charactersOf(builder).map((character) => character.width);
const close = (numbers) => numbers.map((number) => expect.closeTo(number, 4));
const textAt = (text, x, spacing, more = {}) => deviceTextElement({
  text, x, y: 16, size: TEXT_EM_SIZE, lang: 'el', direction: 'ltr', advance: lengthOf(text, spacing), fill: '#000000', spacing, ...more,
});
const textElementsOf = (builder) => builder.svgCode.match(/<text [^>]*>[^<]*<\/text>/g) ?? [];

afterEach(() => {
  device.measurer = null;
  BlissSVGBuilder.setTextDrawer(null);
});

describe('BlissSVGBuilder font run letter space', () => {
  describe('when the device draws a text and a number is written', () => {
    it('stands every letter the number further on than the one before it', () => {
      const builder = measured('[letter-space=0.5]||!λμν!');
      expect(startsOf(builder)).toEqual(close([0, 2.5, 5]));
      expect(widthsOf(builder)).toEqual(close([BOX, BOX, BOX]));
    });

    it('writes the text once, with the number as the letter spacing of its element', () => {
      const builder = measured('[letter-space=0.5]||!λμν!');
      expect(textElementsOf(builder)).toEqual([textAt('λμν', -CUT, 0.5)]);
      expect(builder.svgCode).toContain(';letter-spacing:0.5px;');
    });

    it('asks the device for the run with the number', () => {
      measured('[letter-space=0.5]||!λμν!');
      expect(device.measurer.mock.calls.length).toBeGreaterThan(0);
      expect(device.measurer.mock.calls.filter(([run]) => run === 'λμν').every(([, size, spacing]) =>
        size === TEXT_EM_SIZE && spacing === 0.5)).toBe(true);
    });

    // pins the document's number against a bracket written on a word before
    // the text: only the document sets the spacing a run is measured with
    it('asks with the document\'s number for a text that follows a word with a bracket of its own', () => {
      measured('[letter-space=0.5]||[color=red]|B313//!νξ!');
      const asked = device.measurer.mock.calls.filter(([run]) => run === 'νξ');
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.every(([, , spacing]) => spacing === 0.5)).toBe(true);
    });

    it('stands what follows the text after its last letter, the wider run counted', () => {
      const after = (input) => charactersOf(measured(input)).at(-1).x;
      expect(after('[letter-space=0.5]||!λμν!/B313') - after('!λμν!/B313')).toBeCloseTo(1, 4);
    });

    it('widens the picture by the number in every gap', () => {
      const widthOf = (input) => Number(measured(input).svgCode.match(/viewBox="[^ ]+ [^ ]+ ([^ ]+) /)[1]);
      expect(widthOf('[letter-space=0.5]||!λμν!') - widthOf('!λμν!')).toBeCloseTo(1, 4);
    });

    it('narrows every gap by a negative number', () => {
      const builder = measured('[letter-space=-0.2]||!λμν!');
      expect(startsOf(builder)).toEqual(close([0, 1.8, 3.6]));
      expect(textElementsOf(builder)).toEqual([textAt('λμν', -CUT, -0.2)]);
    });

    it.each([['default'], ['0']])('keeps the font\'s own spacing for %s', (value) => {
      expect(measured(`[letter-space=${value}]||!λμν!`).svgCode).toBe(measured('!λμν!').svgCode);
    });

    it('leaves the gap between the text and a Bliss character alone', () => {
      const gapOf = (input) => {
        const [symbol, letter] = charactersOf(measured(input));
        return letter.x - symbol.x - symbol.width;
      };
      expect(gapOf('[letter-space=0.5]||B313/!λμ!')).toBeCloseTo(gapOf('B313/!λμ!'), 10);
    });
  });

  describe('when the number is written another way', () => {
    it('draws the same for the options argument as for the bracket', () => {
      expect(measured('!λμν!', { letterSpace: 0.5 }).svgCode).toBe(measured('[letter-space=0.5]||!λμν!').svgCode);
    });

    it('draws the same for the older name, read as the room between the letter boxes', () => {
      expect(measured(`[external-glyph-space=${0.5 + letterBoxCuts}]||!λμν!`).svgCode)
        .toBe(measured('[letter-space=0.5]||!λμν!').svgCode);
    });

    it('draws the same for the X spelling of the text', () => {
      expect(measured('[letter-space=0.5]||Xλμν').svgCode).toBe(measured('[letter-space=0.5]||!λμν!').svgCode);
    });
  });

  describe('when a letter of the spaced run is drawn apart', () => {
    it('stands every letter where the whole run puts it', () => {
      expect(startsOf(measured('[letter-space=0.5]||!λ!/[color=red]!μ!/!ν!'))).toEqual(close([0, 2.5, 5]));
    });

    it('writes each piece with the letter spacing, at its letter\'s place', () => {
      expect(textElementsOf(measured('[letter-space=0.5]||!λ!/[color=red]!μ!/!νξ!'))).toEqual([
        textAt('λ', -CUT, 0.5),
        textAt('μ', 2.5 - CUT, 0.5, { fill: 'red' }),
        textAt('νξ', 5 - CUT, 0.5),
      ]);
    });
  });

  describe('when the app\'s text drawer draws the text', () => {
    it('draws and stands the run the same whatever number is written', () => {
      BlissSVGBuilder.setTextDrawer(barDrawer);
      const spaced = new BlissSVGBuilder('[letter-space=0.5]||!λμν!/B313');
      const plain = new BlissSVGBuilder('!λμν!/B313');
      expect(startsOf(spaced)).toEqual(startsOf(plain));
      expect(spaced.svgCode).toBe(plain.svgCode);
    });
  });

  describe('when the device draws a caption', () => {
    it('measures the caption with no spacing', () => {
      measured('[letter-space=0.5]||B313{λμ}');
      const asked = device.measurer.mock.calls.filter(([run]) => run === 'λμ');
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.every(([, , spacing]) => (spacing ?? 0) === 0)).toBe(true);
    });

    it('draws the picture it draws with nothing written', () => {
      expect(measured('[letter-space=0.5]||B313{λμ}').svgCode).toBe(measured('B313{λμ}').svgCode);
    });
  });

  describe('when the picture is saved', () => {
    it('keeps the number and the text as written', () => {
      const builder = measured('[letter-space=0.5]||!λμν!');
      expect(builder.toString()).toBe('[letter-space=0.5]||!λμν!');
      expect(measured(builder.toString()).svgCode).toBe(builder.svgCode);
    });
  });
});
