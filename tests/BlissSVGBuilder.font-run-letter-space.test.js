import { describe, it, expect, vi, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { deviceTextElement } from '../src/lib/bliss-text-measure.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { letterBoxCuts } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins what the option `letter-space` does to a text that a font draws as
 * one run: a text the device's font draws is written letter by letter, each
 * letter at its own place and with no letter spacing, and a run the app's
 * text drawer draws does not take the option.
 *
 * Covers:
 * - A text the device draws: where its letters stand, the element written,
 *   what the device is asked, what stands after the text, `default` and 0.
 * - A number under zero, also by more than the letters are wide: every
 *   letter moves by the number for each letter before it, and none is lost.
 * - The same picture from the bracket, the options argument, the older name
 *   `external-glyph-space` and the X spelling of the text.
 * - A letter drawn apart inside a spaced run.
 * - A text the app's text drawer draws: unchanged by the option.
 * - A caption the device draws: unchanged by the option, and never spaced.
 * - The save.
 *
 * Does NOT cover:
 * - The option among built-in letters, its values and its refusals, see
 *   `BlissSVGBuilder.letter-space.test.js`.
 * - How the run routine places the letters of a spaced run, and a run from
 *   right to left, see `bliss-text-run.whole-run-letter-space.test.js`.
 * - How the text element writes its letters, and that the device measures
 *   with no spacing, see `bliss-text-measure.letter-spacing.test.js`. The
 *   device here is a fake.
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

// A font that gives every letter a room of 2. It knows no letter spacing.
const lengthOf = (text) => [...text].length * ROOM;
const fontDevice = () => Object.assign(
  vi.fn((run) => ({
    text: run, lang: 'el', direction: 'ltr', trusted: true,
    advance: lengthOf(run), inkLeft: 0.25, inkRight: lengthOf(run) - 0.25,
  })),
  { advanceOf: vi.fn((part) => lengthOf(part)) },
);
// A text drawer of the same font: every letter a bar 1.5 wide, 0.25 into its room.
const barDrawer = (text) => ({
  path: [...text].map((_, index) => `M${index * ROOM + 0.25},0h1.5v-4h-1.5z`).join(''),
  advance: [...text].length * ROOM,
});

const measured = (input, options) => {
  device.measurer = fontDevice();
  return new BlissSVGBuilder(input, options);
};
const charactersOf = (builder) => builder.elements.children[0].children;
const startsOf = (builder) => charactersOf(builder).map((character) => character.x);
const widthsOf = (builder) => charactersOf(builder).map((character) => character.width);
const close = (numbers) => numbers.map((number) => expect.closeTo(number, 4));
// The element of a text written whole at x, and of one written letter by
// letter with a spacing between its letters.
const textAt = (text, x, more = {}) => deviceTextElement({
  text, x, y: 16, size: TEXT_EM_SIZE, lang: 'el', direction: 'ltr', advance: lengthOf(text), fill: '#000000', ...more,
});
const spacedTextAt = (text, x, spacing, more = {}) => textAt(text, x, {
  letters: [...text].map((letter, index) => ({ text: letter, x: index * (ROOM + spacing) })), ...more,
});
const textElementsOf = (builder) => builder.svgCode.match(/<text [^>]*>.*?<\/text>/g) ?? [];
const tspanLettersOf = (builder) => Array.from(builder.svgCode.matchAll(/<tspan x="[^"]*">([^<]*)<\/tspan>/g), (match) => match[1]);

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

    it('writes the text once, one tspan a letter, each at its letter\'s place less the cut', () => {
      const builder = measured('[letter-space=0.5]||!λμν!');
      expect(textElementsOf(builder)).toEqual([spacedTextAt('λμν', -CUT, 0.5)]);
      expect(builder.svgCode).toContain('><tspan x="-0.382">λ</tspan><tspan x="2.118">μ</tspan><tspan x="4.618">ν</tspan></text>');
    });

    it('writes no letter spacing on the element', () => {
      const svg = measured('[letter-space=0.5]||!λμν!').svgCode;
      expect(svg).toContain(';letter-spacing:0;');
      expect(svg).not.toContain('letter-spacing:0.5');
    });

    it('asks the device for the run and for its parts with no spacing', () => {
      measured('[letter-space=0.5]||!λμν!');
      expect(device.measurer.mock.calls.length).toBeGreaterThan(0);
      expect(device.measurer.mock.calls.every((call) => call.length === 2 && call[1] === TEXT_EM_SIZE)).toBe(true);
      expect(device.measurer.advanceOf.mock.calls.length).toBeGreaterThan(0);
      expect(device.measurer.advanceOf.mock.calls.every((call) => call.length === 3)).toBe(true);
    });

    // pins the document's number against a bracket written on a word before
    // the text: only the document sets the spacing of a run
    it('spaces a text that follows a word with a bracket of its own by the document\'s number', () => {
      const builder = measured('[letter-space=0.5]||[color=red]|B313//!νξ!');
      const [first, second] = builder.elements.children.at(-1).children;
      expect(second.x - first.x).toBeCloseTo(2.5, 4);
    });

    it('stands what follows the text after its last letter, the wider run counted', () => {
      const after = (input) => charactersOf(measured(input)).at(-1).x;
      expect(after('[letter-space=0.5]||!λμν!/B313') - after('!λμν!/B313')).toBeCloseTo(1, 4);
    });

    it('widens the picture by the number in every gap', () => {
      const widthOf = (input) => Number(measured(input).svgCode.match(/viewBox="[^ ]+ [^ ]+ ([^ ]+) /)[1]);
      expect(widthOf('[letter-space=0.5]||!λμν!') - widthOf('!λμν!')).toBeCloseTo(1, 4);
    });

    it.each([['default'], ['0']])('keeps the font\'s own spacing for %s, and writes the text whole', (value) => {
      const builder = measured(`[letter-space=${value}]||!λμν!`);
      expect(builder.svgCode).toBe(measured('!λμν!').svgCode);
      expect(textElementsOf(builder)).toEqual([textAt('λμν', -CUT)]);
    });

    it('leaves the gap between the text and a Bliss character alone', () => {
      const gapOf = (input) => {
        const [symbol, letter] = charactersOf(measured(input));
        return letter.x - symbol.x - symbol.width;
      };
      expect(gapOf('[letter-space=0.5]||B313/!λμ!')).toBeCloseTo(gapOf('B313/!λμ!'), 10);
    });
  });

  describe('when the number is under zero', () => {
    it('narrows every gap', () => {
      const builder = measured('[letter-space=-0.2]||!λμν!');
      expect(startsOf(builder)).toEqual(close([0, 1.8, 3.6]));
      expect(textElementsOf(builder)).toEqual([spacedTextAt('λμν', -CUT, -0.2)]);
    });

    // a symbol, the letters, a symbol: the first symbol and the first letter
    // stay, each later letter moves by the number for each letter before it,
    // and what follows the text moves with the last letter, as it does after
    // built-in letters. Counted from the first symbol: where a letter is
    // carried left of it the whole line moves right to make room, see
    // `BlissSVGBuilder.room-left-of-start.test.js`.
    it.each([
      ['Γι', -1.2], ['Γι', -1.3], ['Kιμ', -1.5], ['Γεια', -3], ['Γεια', -5], ['Γεια', -10],
    ])('moves every letter of %s by %s for each letter before it, and loses none', (text, number) => {
      const spaced = measured(`[letter-space=${number}]||B313/!${text}!/B291`);
      const plain = measured(`B313/!${text}!/B291`);
      const count = [...text].length;
      const fromFirst = (builder) => startsOf(builder).map((x, _, starts) => x - starts[0]);
      const moved = fromFirst(spaced).map((x, index) => x - fromFirst(plain)[index]);
      expect(moved).toEqual(close([0, ...[...text].map((_, index) => index * number), (count - 1) * number]));
      expect(tspanLettersOf(spaced)).toEqual([...text]);
      expect(textElementsOf(spaced)).toHaveLength(1);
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

    it('writes a lone letter whole and a stretch of several letter by letter, each at its place', () => {
      expect(textElementsOf(measured('[letter-space=0.5]||!λ!/[color=red]!μ!/!νξ!'))).toEqual([
        textAt('λ', -CUT),
        textAt('μ', 2.5 - CUT, { fill: 'red' }),
        spacedTextAt('νξ', 5 - CUT, 0.5),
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
    // a caption's fixed letter gap is a rule for the boxes of built-in
    // letters: one the device draws keeps the font's own spacing
    it('writes the caption whole, in no tspan', () => {
      const svg = measured('B313{λμ}').svgCode;
      expect(svg).toContain('>λμ</text>');
      expect(svg).not.toContain('<tspan');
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
