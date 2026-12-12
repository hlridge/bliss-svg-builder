import { describe, it, expect, vi, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { TEXT_EM_SIZE, WARNING_CODES } from '../src/lib/bliss-constants.js';
import { filledPathPoints, furthestApart } from './utils/flatten-path.js';

/**
 * Pins how a run of X letters is drawn when a letter of it has no outline
 * among the X letters (`XΓεια`, `Xhαllo`): as an inline text of the same
 * letters is, by the same four steps, one character for each letter. A run
 * whose letters all have shapes, a hyphen among them (`Xhello-world`), is
 * one character for each letter too.
 *
 * Covers:
 * - The picture is the one the inline text of the same letters gives: the
 *   letter shapes the text drawing has, a box for a letter nothing draws, the
 *   same box and the same distances to neighbours.
 * - `MISSING_LETTER_SHAPES` names the letters drawn as boxes, once for a run,
 *   with the run in its text spelling; a run whose letters all have shapes
 *   reports nothing.
 * - A text drawer draws the run where the built-in shapes cannot, whole,
 *   standing by its advance less the cut at each end.
 * - The run is one character a letter and is saved in its text spelling.
 *
 * Does NOT cover:
 * - How a run is read into one character or several, see
 *   `BlissSVGBuilder.text-fallback.test.js` and `BlissParser.x-codes.test.js`.
 * - The device's own font drawing such a run in a browser, see
 *   `BlissSVGBuilder.device-text.test.js`.
 * - Inline text itself, see `BlissSVGBuilder.inline-text.test.js`.
 */

const build = (input) => new BlissSVGBuilder(input);
const charactersOf = (builder) => builder.elements.children[0].children;
const missingLetters = (builder) =>
  builder.warnings.filter((warning) => warning.code === WARNING_CODES.MISSING_LETTER_SHAPES);

// What is drawn, apart from what tells one character from another: every
// element with paint or path data, and the box of the picture.
const drawingOf = (input) => {
  const svg = build(input).svgCode;
  return { viewBox: svg.match(/viewBox="[^"]*"/)[0], drawn: svg.match(/<(path|text)[^>]*>/g) };
};

afterEach(() => BlissSVGBuilder.setTextDrawer(null));

describe('BlissSVGBuilder X letters without shapes', () => {
  describe('when a run holds a letter with no outline among the X letters', () => {
    it.each([
      ['XΓεια', '!Γεια!'],
      ['Xλ', '!λ!'],
      ['Xhαllo', '!hαllo!'],
      ['Xpiǎ', '!piǎ!'],
      ['[color=red]XΓ', '[color=red]!Γ!'],
      ['[color=red]||Xhαllo', '[color=red]||!hαllo!'],
      ['[stroke-width=1]||Xhαllo', '[stroke-width=1]||!hαllo!'],
      ['B313/Xhαllo', 'B313/!hαllo!'],
      ['Xhαllo/B313', '!hαllo!/B313'],
      // Letters written one by one are one run as soon as one of them has no outline.
      ['XK/XΓ/XK', '!KΓK!'],
      ['Xhαllo//XΓ', '!hαllo!//!Γ!'],
      ['[background-area=ink;background=yellow]Xhαllo', '[background-area=ink;background=yellow]!hαllo!'],
    ])('draws %s as %s is drawn', (run, text) => {
      expect(drawingOf(run)).toEqual(drawingOf(text));
    });

    // A text whose letters all have a built-in shape is one character a
    // letter, each its own path written with the outline's own numbers; the X
    // run with a hyphen is still one character, one path of rounded numbers.
    // The same ink in the same place, in other pieces.
    it.each([
      ['Xhello-world', '!hello-world!'],
      ['XM-M', '!M-M!'],
      ['XAnna-Karin', '!Anna-Karin!'],
    ])('draws %s with the ink of %s, in the same frame', (run, text) => {
      const [runSvg, textSvg] = [build(run).svgCode, build(text).svgCode];
      expect(runSvg.match(/viewBox="[^"]*"/)[0]).toBe(textSvg.match(/viewBox="[^"]*"/)[0]);
      expect(runSvg).not.toContain('<text');
      expect(textSvg).not.toContain('<text');
      expect(filledPathPoints(runSvg).length).toBeGreaterThan(0);
      expect(furthestApart(filledPathPoints(runSvg), filledPathPoints(textSvg))).toBeLessThan(0.00021);
    });

    it.each(['XΓεια', 'Xλ', 'Xhαllo', 'Xhello-world', 'B291;Xλ'])('writes no text element for %s where nothing measures the device font', (input) => {
      expect(build(input).svgCode).not.toContain('<text');
    });

    it('draws a box for each letter nothing can draw, and the other letters as shapes', () => {
      const svg = build('Xhαllo').svgCode;
      expect(svg.match(/h2v4h-2z/g)).toHaveLength(1);
      expect(svg).toMatch(/<path stroke="none" fill="#000000" d="M[^"]+"\/>/);
    });

    it('takes the room of what is drawn', () => {
      expect(charactersOf(build('XΓ'))[0].width).toBe(2);
      expect(charactersOf(build('XΓ/B313')).map((character) => character.x)).toEqual([0, 4]);
    });

    it('draws a letter in a part slot the same way', () => {
      const svg = build('B291;Xλ').svgCode;
      expect(svg.match(/h2v4h-2z/g)).toHaveLength(1);
    });
  });

  describe('when it reports what it could not draw', () => {
    it('names each letter drawn as a box once, with the run in its text spelling', () => {
      expect(build('XΓεια').warnings).toEqual([{
        code: WARNING_CODES.MISSING_LETTER_SHAPES,
        message: 'No letter shape for "Γ", "ε", "ι", "α" in an inline text: each is drawn as an empty box.',
        source: '!Γεια!',
      }]);
    });

    it('names only the letters without a shape', () => {
      expect(missingLetters(build('Xhαllo')).map((warning) => warning.message))
        .toEqual(['No letter shape for "α" in an inline text: each is drawn as an empty box.']);
    });

    it.each(['Xhello-world', 'XM-M', 'XAnna-Karin'])('reports nothing for %s, whose letters all have shapes', (input) => {
      expect(build(input).warnings).toEqual([]);
    });

    it.each([
      ['Xλ', ['!λ!']],
      ['B291;Xλ', ['!λ!']],
      ['Xh/Xα/Xl', ['!hαl!']],
      ['XΓ//Xhαllo', ['!Γ!', '!hαllo!']],
      ['[color=red]Xλ', ['!λ!']],
      ['XΓ/XΓ', ['!ΓΓ!']],
    ])('reports %s once for each run, as %j', (input, sources) => {
      expect(missingLetters(build(input)).map((warning) => warning.source)).toEqual(sources);
    });

    it('reports again when the picture is changed', () => {
      const builder = build('XΓ');
      builder.setOptions({ color: 'red' });
      expect(missingLetters(builder)).toHaveLength(1);
    });
  });

  describe('when the app has a text drawer', () => {
    const SQUARE = { path: 'M1,-2h3v2h-3z', advance: 5 };

    it('draws the run with it, once, by its advance less the cut at each end, and reports nothing', () => {
      const drawer = vi.fn(() => SQUARE);
      BlissSVGBuilder.setTextDrawer(drawer);
      const builder = build('B313/XΓεια');
      // the run's box starts a character gap after B313 (10) and one cut
      // (136/356) after where the drawing is written from; its ink starts 1 in
      expect(builder.svgCode).toContain('<path stroke="none" fill="#000000" d="M10.618,14h3v2h-3z"/>');
      expect(builder.svgCode.match(/h3v2h-3z/g)).toHaveLength(1);
      expect(builder.warnings).toEqual([]);
      // asked for the run, and for the place of each letter in it: the text
      // through the letter and the letter alone, each once
      expect(drawer.mock.calls.every(([, size]) => size === TEXT_EM_SIZE)).toBe(true);
      expect(drawer.mock.calls.map(([text]) => text).sort()).toEqual(['Γεια', 'Γ', 'Γε', 'Γει', 'ε', 'ι', 'α'].sort());
    });

    it('asks for a letter alone where it cannot draw the whole run', () => {
      const drawer = vi.fn((text) => (text === 'α' ? SQUARE : null));
      BlissSVGBuilder.setTextDrawer(drawer);
      const builder = build('Xhαllo');
      expect(builder.svgCode).not.toContain('h2v4h-2z');
      expect(builder.warnings).toEqual([]);
      expect(drawer.mock.calls.map(([text]) => text)).toEqual(['hαllo', 'α']);
    });

    it('is not asked for a run whose letters all have shapes', () => {
      const drawer = vi.fn(() => SQUARE);
      BlissSVGBuilder.setTextDrawer(drawer);
      build('Xhello-world');
      expect(drawer).not.toHaveBeenCalled();
    });
  });

  describe('when the run is read and saved', () => {
    it.each([
      ['XΓεια', '!Γεια!', 4],
      ['Xhαllo', '!hαllo!', 5],
      ['B291;Xλ', 'B291;!λ!', 1],
      ['[color=red]Xλ', '[color=red]!λ!', 1],
    ])('reads %s as one character a letter and saves it as %s', (input, saved, count) => {
      const builder = build(input);
      expect(charactersOf(builder)).toHaveLength(count);
      expect(builder.toString()).toBe(saved);
    });

    it('reads Xhello-world, whose letters all have shapes, as one character for each letter', () => {
      const builder = build('Xhello-world');
      expect(charactersOf(builder).map((character) => character.char)).toEqual([...'hello-world']);
      expect(builder.toString()).toBe('!hello-world!');
    });

    it('is drawn the same from what was saved', () => {
      const first = build('B313/Xhαllo//XΓεια');
      expect(build(first.toString()).svgCode).toBe(first.svgCode);
      expect(new BlissSVGBuilder(first.toJSON()).svgCode).toBe(first.svgCode);
    });
  });
});
