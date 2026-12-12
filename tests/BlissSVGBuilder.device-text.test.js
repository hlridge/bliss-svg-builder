import { describe, it, expect, vi, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { deviceTextElement } from '../src/lib/bliss-text-measure.js';
import { TEXT_EM_SIZE, WARNING_CODES } from '../src/lib/bliss-constants.js';

/**
 * Pins what a build does with text the device's own font draws: a run with a
 * letter that has no built-in shape, in a program that measures such a run
 * (a browser).
 *
 * Covers:
 * - An inline text is written as one `<text>` element, in the text's colour,
 *   with no warning. It is one character a letter and stands by the length
 *   the device measured less the cut at each end, as built-in letters stand
 *   by their boxes; a caption is placed by the ink the device measured.
 * - A letter with something of its own (a bracket written on every letter)
 *   is drawn apart, as a text element of its own.
 * - A run of X letters holding a letter with no shape is drawn the same way,
 *   as the inline text of its letters is.
 * - The picture is as high as the one built where nothing measures.
 * - A run the built-in letters draw is never measured.
 * - The app's text drawer comes first; a run the device cannot measure is
 *   drawn letter by letter, with boxes and the warning.
 * - What is saved is the same whatever draws the text.
 *
 * Does NOT cover:
 * - The measuring itself and the element letter by letter, see
 *   `bliss-text-measure.test.js`. The measurer here is a fake.
 * - Real browsers, see `tests/browser/`.
 * - The order of the four steps in the layout, see `bliss-text-run.test.js`.
 * - What ends a run, what draws a letter apart and a letter that stands in
 *   no run, see `BlissSVGBuilder.font-run-letters.test.js`.
 * - `letter-space` on a text the device draws, see
 *   `BlissSVGBuilder.font-run-letter-space.test.js`.
 */

const device = vi.hoisted(() => ({ measurer: null }));
vi.mock('../src/lib/bliss-text-measure.js', async (importOriginal) => ({
  ...(await importOriginal()),
  deviceRunMeasurer: () => device.measurer,
}));

// A device that measures every text the same: 10 long with ink from 0.5 to 9
// at the size of the built-in letters, 6 long with ink from 0.25 to 5.75 at
// any other size.
const measureAs = (more = {}) => vi.fn((run, size) => ({
  text: run, lang: 'el', direction: 'ltr', trusted: true,
  ...(size === TEXT_EM_SIZE ? { advance: 10, inkLeft: 0.5, inkRight: 9 } : { advance: 6, inkLeft: 0.25, inkRight: 5.75 }),
  ...more,
}));

const builtOn = (measurer, input) => {
  device.measurer = measurer;
  return new BlissSVGBuilder(input);
};
const builtWithout = (input) => builtOn(null, input);
const charactersOf = (builder) => builder.elements.children[0].children;
// What every letter's box is cut by at each end; a run is written from one
// cut before where its first box starts, a number the picture holds to four
// decimals.
const CUT = 136 / 356;
const RUN_START = -0.382;
// The fake answers no length for a part of a run, so the four letters of
// its 10 long run stand at even shares of it.
const EVEN_SHARES = [0, 2.5, 5, 7.5];
const endOf = (character) => character.x + character.width;
const viewBoxOf = (builder) => builder.svgCode.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
const inlineText = (more) => deviceTextElement({
  text: 'Γεια', x: RUN_START, y: 16, size: TEXT_EM_SIZE, lang: 'el', direction: 'ltr', advance: 10, fill: '#000000', ...more,
});
const captionText = (more) => deviceTextElement({
  text: 'Γεια', x: 1, y: 23.2524, size: 3.4, lang: 'el', direction: 'ltr', advance: 6, fill: '#000000', ...more,
});

afterEach(() => {
  device.measurer = null;
  BlissSVGBuilder.setTextDrawer(null);
});

describe('BlissSVGBuilder device text', () => {
  describe('when the device draws an inline text', () => {
    it('writes the text as one text element, written from one cut before where its first box starts', () => {
      const svg = builtOn(measureAs(), '!Γεια!').svgCode;
      expect(svg).toContain(inlineText());
      expect(svg.split('<text')).toHaveLength(2);
    });

    it('draws no box and reports no letter as missing', () => {
      const builder = builtOn(measureAs(), '!Γεια!');
      expect(builder.svgCode).not.toContain('h2v4h-2z');
      expect(builder.warnings).toEqual([]);
    });

    it('writes the element between paths, never inside one, and leaves no empty path', () => {
      const svg = builtOn(measureAs(), 'B313/!Γεια!/B313').svgCode;
      const [before, after] = svg.split(inlineText({ x: 10 + RUN_START }));
      expect(before.endsWith('"/>')).toBe(true);
      expect(after.startsWith('<path d="M')).toBe(true);
      expect(svg).not.toContain('d=""');
    });

    it('takes the room of its length less the cut at each end, not of its ink, one character a letter', () => {
      const builder = builtOn(measureAs(), '!Γεια!');
      const characters = charactersOf(builder);
      expect(characters.map((character) => character.char)).toEqual(['Γ', 'ε', 'ι', 'α']);
      expect(characters.map((character) => character.x)).toEqual(EVEN_SHARES);
      expect(endOf(characters[3])).toBeCloseTo(10 - 2 * CUT, 10);
      expect(viewBoxOf(builder)).toEqual([-0.75, -0.75, 10.736, 21.5]);
    });

    it('stands a character gap after the symbol before it, by its first box', () => {
      const builder = builtOn(measureAs(), 'B313/!Γεια!');
      expect(charactersOf(builder).map((character) => character.x)).toEqual([0, ...EVEN_SHARES.map((share) => 10 + share)]);
      expect(builder.svgCode).toContain(inlineText({ x: 10 + RUN_START }));
    });

    it('stands the symbol after it a character gap from where its last box ends', () => {
      const characters = charactersOf(builtOn(measureAs(), '!Γεια!/B313'));
      expect(characters.slice(0, 4).map((character) => character.x)).toEqual(EVEN_SHARES);
      expect(characters[4].x).toBeCloseTo(10 - 2 * CUT + 2, 10);
    });

    it('stands by its length whatever its ink: ink that reaches before the start of the run moves nothing', () => {
      const builder = builtOn(measureAs({ inkLeft: -0.4 }), '!Γεια!');
      expect(charactersOf(builder).map((character) => character.x)).toEqual(EVEN_SHARES);
      expect(endOf(charactersOf(builder)[3])).toBeCloseTo(10 - 2 * CUT, 10);
      expect(builder.svgCode).toContain(inlineText());
    });

    it('writes a text from right to left from its right end, in the same room, its first letter rightmost', () => {
      const builder = builtOn(measureAs({ direction: 'rtl' }), 'B313/!Γεια!');
      expect(charactersOf(builder).map((character) => character.x)).toEqual([0, ...[...EVEN_SHARES].reverse().map((share) => 10 + share)]);
      expect(builder.svgCode).toContain(inlineText({ x: 10 + RUN_START, direction: 'rtl' }));
      expect(builder.svgCode).toContain('<text x="19.618" y="16"');
    });

    it('writes the text as the device measured it, in the language it measured in', () => {
      const svg = builtOn(measureAs({ text: 'Γ<ια', lang: 'sv' }), '!Γεια!').svgCode;
      expect(svg).toContain(inlineText({ text: 'Γ<ια', lang: 'sv' }));
      expect(svg).toContain('>Γ&lt;ια</text>');
    });

    it('fills the text in the colour of the text', () => {
      expect(builtOn(measureAs(), '[color=red]||!Γεια!').svgCode).toContain(inlineText({ fill: 'red' }));
    });

    it('draws a run whole over one copy of it in the paint of a background that follows its ink, where the bracket is written on the word', () => {
      const svg = builtOn(measureAs(), '[background-area=ink;background=yellow]|!Γεια!').svgCode;
      const under = svg.indexOf(inlineText({ fill: 'yellow', outline: 0.8 }));
      expect(under).toBeGreaterThan(-1);
      expect(svg.indexOf(inlineText())).toBeGreaterThan(under);
      expect(svg.split('<text')).toHaveLength(3);
    });

    // note: a character bracket before a text is written on every letter, and
    // a letter with something of its own is drawn apart from its neighbours
    it('draws the text in the paint of a background that follows its ink, with a line around it, under the text itself: a letter at a time where the bracket is written on every letter', () => {
      const svg = builtOn(measureAs(), '[background-area=ink;background=yellow]!Γεια!').svgCode;
      const letterAt = (index, more) => inlineText({ text: 'Γεια'[index], x: RUN_START + EVEN_SHARES[index], ...more });
      const copies = EVEN_SHARES.map((_, index) => svg.indexOf(letterAt(index, { fill: 'yellow', outline: 0.8 })));
      const letters = EVEN_SHARES.map((_, index) => svg.indexOf(letterAt(index)));
      expect(Math.min(...copies)).toBeGreaterThan(-1);
      expect(Math.min(...letters)).toBeGreaterThan(Math.max(...copies));
      expect(svg.split('<text')).toHaveLength(9);
    });

    it('measures at the size of the built-in letters', () => {
      const measurer = measureAs();
      builtOn(measurer, '!Γεια!');
      expect(measurer.mock.calls.every(([run, size]) => run === 'Γεια' && size === TEXT_EM_SIZE)).toBe(true);
      expect(measurer).toHaveBeenCalled();
    });

    it('is as high as the picture built where nothing measures', () => {
      const here = viewBoxOf(builtOn(measureAs(), 'B313/!Γεια!'));
      const there = viewBoxOf(builtWithout('B313/!Γεια!'));
      expect([here[1], here[3]]).toEqual([there[1], there[3]]);
    });
  });

  describe('when the device draws a caption', () => {
    it('writes the caption as one text element in its row, centred on its word by its ink', () => {
      const svg = builtOn(measureAs(), 'B313{Γεια}').svgCode;
      expect(svg).toContain(`    <g fill="#000000">${captionText()}</g>`);
      expect(svg.split('<text')).toHaveLength(2);
    });

    it('draws no box and reports no letter as missing', () => {
      const builder = builtOn(measureAs(), 'B313{Γεια}');
      expect(builder.svgCode).not.toContain('v2.3641h');
      expect(builder.warnings).toEqual([]);
    });

    it('measures at the size the caption is drawn at', () => {
      const measurer = measureAs();
      builtOn(measurer, 'B313{Γεια}');
      expect(measurer.mock.calls.every(([run, size]) => run === 'Γεια' && size === 3.4)).toBe(true);
      expect(measurer).toHaveBeenCalled();
    });

    it('fills the caption in the colour of the caption', () => {
      const svg = builtOn(measureAs(), '[caption-color=red]||B313{Γεια}').svgCode;
      expect(svg).toContain(`<g fill="red">${captionText({ fill: 'red' })}</g>`);
    });

    it('writes a caption from right to left from its right end', () => {
      const svg = builtOn(measureAs({ direction: 'rtl' }), 'B313{Γεια}').svgCode;
      expect(svg).toContain(captionText({ direction: 'rtl' }));
      expect(svg).toContain('<text x="7" y="23.2524"');
    });

    it('gives the word the room the measured ink of its caption needs', () => {
      const narrow = builtOn(measureAs(), 'B313{Γεια}//B313');
      const wide = builtOn(measureAs({ advance: 30, inkLeft: 1, inkRight: 29 }), 'B313{Γεια}//B313');
      expect(viewBoxOf(wide)[2] - viewBoxOf(narrow)[2]).toBeCloseTo(28 - 8, 4);
    });

    it('is as high as the picture built where nothing measures', () => {
      const here = viewBoxOf(builtOn(measureAs(), 'B313{Γεια}'));
      const there = viewBoxOf(builtWithout('B313{Γεια}'));
      expect(here).toEqual(there);
    });
  });

  describe('when the device draws a run of X letters', () => {
    const drawingOf = (builder) => ({
      viewBox: builder.svgCode.match(/viewBox="[^"]*"/)[0],
      drawn: builder.svgCode.match(/<(path|text)[^>]*>[^<]*/g),
    });

    it('writes the run as one text element, with no box and no warning', () => {
      const builder = builtOn(measureAs(), 'XΓεια');
      expect(builder.svgCode).toContain(inlineText());
      expect(builder.svgCode.split('<text')).toHaveLength(2);
      expect(builder.svgCode).not.toContain('h2v4h-2z');
      expect(builder.warnings).toEqual([]);
    });

    it.each([
      ['XΓεια', '!Γεια!'],
      ['Xhαllo', '!hαllo!'],
      ['B313/XΓεια', 'B313/!Γεια!'],
      ['XΓεια/B313', '!Γεια!/B313'],
      ['[color=red]XΓεια', '[color=red]!Γεια!'],
      ['[color=red]||XΓεια', '[color=red]||!Γεια!'],
      ['[background-area=ink;background=yellow]XΓεια', '[background-area=ink;background=yellow]!Γεια!'],
    ])('draws %s as %s is drawn', (run, text) => {
      expect(drawingOf(builtOn(measureAs(), run))).toEqual(drawingOf(builtOn(measureAs(), text)));
    });

    it('hands the device the whole run, at the size of the built-in letters', () => {
      const measurer = measureAs();
      builtOn(measurer, 'Xhαllo');
      expect(measurer).toHaveBeenCalled();
      expect(measurer.mock.calls.every(([run, size]) => run === 'hαllo' && size === TEXT_EM_SIZE)).toBe(true);
    });

    it('draws a letter in a part slot with the device too', () => {
      const builder = builtOn(measureAs(), 'B291;Xλ');
      expect(builder.svgCode).toContain('>λ</text>');
      expect(builder.warnings).toEqual([]);
    });

    it('asks the text drawer first', () => {
      const measurer = measureAs();
      BlissSVGBuilder.setTextDrawer(() => ({ path: 'M1,-2h3v2h-3z', advance: 5 }));
      const builder = builtOn(measurer, 'XΓεια');
      expect(builder.svgCode).not.toContain('<text');
      expect(measurer).not.toHaveBeenCalled();
    });

    it('draws boxes and reports them where the device cannot measure the run', () => {
      const builder = builtOn(() => null, 'XΓεια');
      expect(builder.svgCode).not.toContain('<text');
      expect(builder.svgCode.match(/h2v4h-2z/g)).toHaveLength(4);
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([[WARNING_CODES.MISSING_LETTER_SHAPES, '!Γεια!']]);
    });

    it('reads the run as one character a letter, saved as it is where nothing measures', () => {
      const here = builtOn(measureAs(), 'B313/XΓεια');
      expect(charactersOf(here).map((character) => character.char)).toEqual(['', 'Γ', 'ε', 'ι', 'α']);
      expect(here.toString()).toBe('B313/!Γεια!');
      expect(here.toJSON()).toEqual(builtWithout('B313/XΓεια').toJSON());
    });
  });

  describe('when the built-in letters draw the text', () => {
    it.each(['!Karl!', 'B313{hi there}', 'B313/!a b!', 'Xhello'])('never asks the device for %s, and draws it as where nothing measures', (input) => {
      const measurer = measureAs();
      const here = builtOn(measurer, input).svgCode;
      expect(measurer).not.toHaveBeenCalled();
      expect(here).toBe(builtWithout(input).svgCode);
    });
  });

  describe('when the app has a text drawer too', () => {
    const SQUARE = { path: 'M1,-2h3v2h-3z', advance: 5 };

    it.each(['!Γεια!', 'B313{Γεια}'])('draws %s with the drawer and never asks the device', (input) => {
      const measurer = measureAs();
      BlissSVGBuilder.setTextDrawer(() => SQUARE);
      const svg = builtOn(measurer, input).svgCode;
      expect(measurer).not.toHaveBeenCalled();
      expect(svg).not.toContain('<text');
      expect(svg).toContain('h3v2h-3z');
    });

    it.each(['!Γεια!', 'B313{Γεια}'])('hands %s to the device where the drawer cannot draw it, before it asks letter by letter', (input) => {
      const drawer = vi.fn(() => null);
      BlissSVGBuilder.setTextDrawer(drawer);
      const builder = builtOn(measureAs(), input);
      expect(builder.svgCode).toContain('>Γεια</text>');
      expect(drawer.mock.calls.every(([text]) => text === 'Γεια')).toBe(true);
      expect(builder.warnings).toEqual([]);
    });
  });

  describe('when the device cannot measure the text', () => {
    it.each([
      ['!Γεια!', 'h2v4h-2z'],
      ['B313{Γεια}', 'v2.3641h'],
    ])('draws %s letter by letter, with a box for each letter and the warning', (input, box) => {
      const builder = builtOn(vi.fn(() => null), input);
      expect(builder.svgCode).not.toContain('<text');
      expect(builder.svgCode).toContain(box);
      expect(builder.warnings.map((warning) => warning.code)).toEqual([WARNING_CODES.MISSING_LETTER_SHAPES]);
      expect(builder.svgCode).toBe(builtWithout(input).svgCode);
    });
  });

  describe('when a picture with device text is saved', () => {
    it.each(['!Γεια!', 'B313{Γεια}', 'B313/!Γεια!//B313{Γεια}'])('saves %s as it is saved where nothing measures', (input) => {
      const here = builtOn(measureAs(), input);
      const saved = [here.toString(), JSON.stringify(here.toJSON())];
      const there = builtWithout(input);
      expect(saved).toEqual([there.toString(), JSON.stringify(there.toJSON())]);
    });

    it('is drawn the same from what was saved', () => {
      const measurer = measureAs();
      const first = builtOn(measurer, 'B313/!Γεια!//B313{Γεια}');
      expect(builtOn(measurer, first.toString()).svgCode).toBe(first.svgCode);
    });
  });

  describe('when a picture is changed after the device stopped measuring', () => {
    it('draws by what measures at the time of the change', () => {
      const builder = builtOn(measureAs(), 'B313/!Γεια!');
      expect(builder.svgCode).toContain('<text');
      device.measurer = null;
      builder.setOptions({ color: 'red' });
      expect(builder.svgCode).not.toContain('<text');
    });
  });
});
