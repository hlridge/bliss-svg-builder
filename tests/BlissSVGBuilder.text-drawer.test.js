import { describe, it, expect, vi, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { TEXT_EM_SIZE, WARNING_CODES } from '../src/lib/bliss-constants.js';
import { layoutTextRun } from '../src/lib/bliss-text-run.js';

/**
 * Pins the call that hands the builder a function to draw text with
 * (`BlissSVGBuilder.setTextDrawer`): what it takes, and what a build does
 * with the function it was given.
 *
 * Covers:
 * - A function and `null` are taken; the call answers nothing.
 * - Anything else throws a `TypeError` that names what the call takes, and
 *   leaves the function given before in place.
 * - The function is asked for the text the built-in letters cannot draw, in
 *   an inline text and in a caption, and for nothing else. For an inline text
 *   it is asked for the parts of the run too that place each letter (the text
 *   through the letter and the letter alone); each text once in a build.
 * - Its drawing stands in the picture as the text's own, filled in the
 *   text's colour, with no warning: an inline text by its advance less the
 *   cut at each end, one character a letter; a caption by its ink.
 * - A function that answers null, throws or answers something that is no
 *   drawing leaves the boxes and the warning, and never an exception.
 * - A run it cannot draw whole is asked for letter by letter, and a letter it
 *   draws stands by its ink among the boxes of the built-in ones.
 * - `null` takes the function away again.
 *
 * Does NOT cover:
 * - What counts as a sound answer, case by case, see
 *   `bliss-text-run.guarded-drawer.test.js`.
 * - A real font read by a real drawer, see
 *   `BlissSVGBuilder.text-drawer-fontkit.test.js`.
 * - Inline text and captions themselves, see `BlissParser.inline-text.test.js`
 *   and `BlissSVGBuilder.caption-storage.test.js`.
 * - The call's presence on the built bundles, see
 *   `BlissSVGBuilder.public-surface.dist.test.js`.
 */

const TEXT_INPUTS = ['!Karl!', '!Γεια!', 'B313{Γεια}', 'Xhello-world', 'B313/!a b!'];
const drawOnce = () => ({ path: 'M0,0h1', advance: 1 });

// A drawing with room on both sides of its ink: a square from 1 to 4 along
// the run, 2 high on the baseline, in a run 5 long.
const SQUARE = { path: 'M1,-2h3v2h-3z', advance: 5 };
const drawSquare = () => SQUARE;

const builtWith = (drawer, input) => {
  BlissSVGBuilder.setTextDrawer(drawer);
  return new BlissSVGBuilder(input);
};
const charactersOf = (builder) => builder.elements.children[0].children;
const endOf = (character) => character.x + character.width;
// What every letter's box is cut by at each end. A run that is drawn whole
// is written from one cut before where its first box starts, so the square's
// ink, 1 into the run, starts at 0.618 (to the four decimals of a path).
const CUT = 136 / 356;
const LETTER_GAP = 272 / 356;
// What the function is asked for an inline text of these four letters: the
// run, then for the place of each letter the text through it and the letter
// alone (the first letter is the text through itself).
const ASKED_FOR_RUN = ['Γεια', 'Γ', 'Γε', 'Γει', 'ε', 'ι', 'α'];
const textsAsked = (drawer) => drawer.mock.calls.map(([text]) => text);
const missingLetterWarnings = (builder) =>
  builder.warnings.filter((warning) => warning.code === WARNING_CODES.MISSING_LETTER_SHAPES);

afterEach(() => BlissSVGBuilder.setTextDrawer(null));

describe('BlissSVGBuilder text drawer', () => {
  describe('when a function or null is handed over', () => {
    it('takes a function and answers nothing', () => {
      expect(BlissSVGBuilder.setTextDrawer(drawOnce)).toBeUndefined();
      BlissSVGBuilder.setTextDrawer(null);
    });

    it('takes null, also where no function was given before', () => {
      expect(BlissSVGBuilder.setTextDrawer(null)).toBeUndefined();
      expect(BlissSVGBuilder.setTextDrawer(null)).toBeUndefined();
    });

    it('takes an arrow function, a method and an async function alike', () => {
      const holder = { draw() { return null; } };
      for (const drawer of [() => null, holder.draw, async () => null]) {
        expect(() => BlissSVGBuilder.setTextDrawer(drawer)).not.toThrow();
      }
      BlissSVGBuilder.setTextDrawer(null);
    });
  });

  describe('when anything else is handed over', () => {
    it.each([
      ['nothing', undefined],
      ['a string', 'Arial'],
      ['a number', 12],
      ['true', true],
      ['false', false],
      ['an object that holds a function', { draw: drawOnce }],
      ['an array of functions', [drawOnce]],
      ['what a drawer answers', { path: 'M0,0h1', advance: 1 }],
    ])('throws a TypeError for %s', (_label, value) => {
      expect(() => BlissSVGBuilder.setTextDrawer(value)).toThrow(TypeError);
    });

    it('throws for a call with no argument', () => {
      expect(() => BlissSVGBuilder.setTextDrawer()).toThrow(TypeError);
    });

    it('says what the call takes', () => {
      expect(() => BlissSVGBuilder.setTextDrawer('Arial'))
        .toThrow('setTextDrawer(): the text drawer is a function, or null to take it away, and a string is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer([drawOnce]))
        .toThrow('and an array is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer({ draw: drawOnce }))
        .toThrow('and an object is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer()).toThrow('and undefined is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer(12)).toThrow('and a number is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer(true)).toThrow('and a boolean is neither.');
    });
  });

  describe('when a function is given and a picture with text is built', () => {
    it.each(TEXT_INPUTS)('draws %s as it draws it with none given, unless it holds a letter with no built-in shape', (input) => {
      const without = new BlissSVGBuilder(input);
      BlissSVGBuilder.setTextDrawer(drawOnce);
      const withDrawer = new BlissSVGBuilder(input);
      BlissSVGBuilder.setTextDrawer(null);
      const same = withDrawer.svgCode === without.svgCode;
      expect(same).toBe(!['!Γεια!', 'B313{Γεια}'].includes(input));
      expect(missingLetterWarnings(withDrawer)).toEqual([]);
      expect(withDrawer.warnings).toEqual(same ? without.warnings : []);
    });

    it('calls the function for the text the built-in letters cannot draw, and for nothing else', () => {
      const drawer = vi.fn(drawOnce);
      BlissSVGBuilder.setTextDrawer(drawer);
      for (const input of TEXT_INPUTS) new BlissSVGBuilder(input).svgCode;
      BlissSVGBuilder.setTextDrawer(null);
      // the inline text and what places its letters at the size of the
      // built-in letters, the caption at the size a caption has where none is
      // written: a caption has no letters to place
      expect(drawer.mock.calls).toEqual([...ASKED_FOR_RUN.map((text) => [text, TEXT_EM_SIZE]), ['Γεια', 3.4]]);
    });

    it('does not ask for a text the built-in letters draw', () => {
      const drawer = vi.fn(drawSquare);
      builtWith(drawer, '!Karl!').svgCode;
      builtWith(drawer, 'B313{Karl}').svgCode;
      expect(drawer).not.toHaveBeenCalled();
    });

    it('asks once for a text in a build, however often the build lays it out', () => {
      const drawer = vi.fn(drawSquare);
      const builder = builtWith(drawer, '!Γεια!');
      builder.svgCode;
      builder.svgCode;
      builder.elements;
      expect(textsAsked(drawer)).toEqual(ASKED_FOR_RUN);
    });

    it('asks again in the next build', () => {
      const drawer = vi.fn(drawSquare);
      builtWith(drawer, '!Γεια!');
      builtWith(drawer, '!Γεια!');
      expect(textsAsked(drawer)).toEqual([...ASKED_FOR_RUN, ...ASKED_FOR_RUN]);
    });

    it('asks the function it has when a picture is changed, not the one it was built with', () => {
      const first = vi.fn(drawSquare);
      const second = vi.fn(drawSquare);
      const builder = builtWith(first, '!Γεια!');
      BlissSVGBuilder.setTextDrawer(second);
      builder.addGroup('B313');
      expect(textsAsked(first)).toEqual(ASKED_FOR_RUN);
      expect(second.mock.calls).toEqual(ASKED_FOR_RUN.map((text) => [text, TEXT_EM_SIZE]));
    });

    it('asks for a caption at the size the caption is drawn at', () => {
      const drawer = vi.fn(drawSquare);
      builtWith(drawer, '[caption-size=5]||B313{Γεια}');
      expect(drawer.mock.calls).toEqual([['Γεια', 5]]);
    });

    it('asks for a caption as it is drawn, without the spaces at its ends', () => {
      const drawer = vi.fn(drawSquare);
      builtWith(drawer, 'B313{ Γεια σου }');
      expect(drawer.mock.calls).toEqual([['Γεια σου', 3.4]]);
    });
  });

  describe('when the function draws an inline text', () => {
    it('draws the text as the one path it answered, filled, written from one cut before its first box', () => {
      const builder = builtWith(drawSquare, '!Γεια!');
      expect(builder.svgCode).toContain('<path stroke="none" fill="#000000" d="M0.618,14h3v2h-3z"/>');
      expect(builder.svgCode.match(/h3v2h-3z/g)).toHaveLength(1);
      expect(builder.svgCode).not.toContain('h2v4h-2z');
    });

    it('reports no letter as missing', () => {
      expect(builtWith(drawSquare, '!Γεια!').warnings).toEqual([]);
    });

    it('takes the room of its advance less the cut at each end, not of its ink, one character a letter', () => {
      const builder = builtWith(drawSquare, '!Γεια!');
      const characters = charactersOf(builder);
      expect(characters.map((character) => character.char)).toEqual(['Γ', 'ε', 'ι', 'α']);
      expect(characters[0].x).toBe(0);
      expect(endOf(characters[3])).toBeCloseTo(5 - 2 * CUT, 10);
      expect(builder.svgCode).toContain('viewBox="-0.75 -0.75 5.736 21.5"');
    });

    it('gives each letter the place the function\'s lengths give it: the text through it less the letter alone', () => {
      // a function that answers a run 5 long for each of its letters, where
      // drawSquare answers 5 for any text and so stands every letter at 0
      const drawEachLetter5Long = (text) => ({ path: SQUARE.path, advance: 5 * [...text].length });
      const characters = charactersOf(builtWith(drawEachLetter5Long, '!Γεια!'));
      expect(characters.map((character) => character.x)).toEqual([0, 5, 10, 15]);
      for (const character of characters) expect(character.width).toBeCloseTo(5 - 2 * CUT, 10);
    });

    it('stands a character gap after the symbol before it, by its first box', () => {
      const builder = builtWith(drawSquare, 'B313/!Γεια!');
      expect(charactersOf(builder)[1].x).toBe(10);
      expect(builder.svgCode).toContain('d="M10.618,14h3v2h-3z"');
    });

    it('stands the symbol after it a character gap from where its last box ends', () => {
      const characters = charactersOf(builtWith(drawSquare, '!Γεια!/B313'));
      expect(characters).toHaveLength(5);
      expect(characters[4].x).toBeCloseTo(5 - 2 * CUT + 2, 10);
    });

    it('fills the drawing in the colour of the text', () => {
      const builder = builtWith(drawSquare, '[color=red]||!Γεια!');
      expect(builder.svgCode).toContain('<path stroke="none" fill="red" d="M0.618,14h3v2h-3z"/>');
    });
  });

  describe('when the function draws a caption', () => {
    it('draws the caption as the one path it answered, centred on its word by its ink', () => {
      const builder = builtWith(drawSquare, 'B313{Γεια}');
      expect(builder.svgCode).toContain('<g fill="#000000"><path d="M2.5,21.2524h3v2h-3z"/></g>');
      expect(builder.svgCode).not.toContain('v2.3641h');
    });

    it('reports no letter as missing', () => {
      expect(builtWith(drawSquare, 'B313{Γεια}').warnings).toEqual([]);
    });

    it('keeps the picture the size the caption rows give it', () => {
      const withDrawer = builtWith(drawSquare, 'B313{Γεια}').svgCode;
      BlissSVGBuilder.setTextDrawer(null);
      const without = new BlissSVGBuilder('B313{Γεια}').svgCode;
      expect(withDrawer.match(/viewBox="[^"]*"/)[0]).toBe(without.match(/viewBox="[^"]*"/)[0]);
    });

    it('asks again at the size the caption falls back to, where the written one cannot be drawn', () => {
      const drawer = vi.fn(drawSquare);
      const builder = builtWith(drawer, '[caption-size=1e308]||B313{Γεια}');
      expect(drawer.mock.calls).toEqual([['Γεια', 1e308], ['Γεια', 3.4]]);
      expect(builder.svgCode).toContain('<g fill="#000000"><path d="M2.5,21.2524h3v2h-3z"/></g>');
      expect(missingLetterWarnings(builder)).toEqual([]);
    });
  });

  describe('when the function cannot draw the text', () => {
    it.each([
      ['answers null', () => null],
      ['throws', () => { throw new Error('no font loaded'); }],
      ['answers nothing', () => undefined],
      ['answers a path with an arc', () => ({ path: 'M0,0A1,1 0 0 1 2,2', advance: 2 })],
      ['answers a path and no advance', () => ({ path: 'M0,0h1' })],
      ['answers a promise', async () => SQUARE],
    ])('draws the boxes and reports the letters where it %s', (_label, drawer) => {
      BlissSVGBuilder.setTextDrawer(null);
      const without = new BlissSVGBuilder('!Γεια!/B313{Γεια}');
      const builder = builtWith(drawer, '!Γεια!/B313{Γεια}');
      expect(builder.svgCode).toBe(without.svgCode);
      expect(builder.warnings).toEqual(without.warnings);
      expect(missingLetterWarnings(builder)).toHaveLength(2);
    });

    it('never throws what the function throws', () => {
      const drawer = () => { throw new TypeError('no font loaded'); };
      expect(() => builtWith(drawer, '!Γεια!').svgCode).not.toThrow();
      expect(() => builtWith(drawer, 'B313{Γεια}').svgCode).not.toThrow();
    });

    it('asks for each letter once after the whole run, and names each missing letter once', () => {
      const drawer = vi.fn(() => null);
      const builder = builtWith(drawer, '!αβα!');
      expect(drawer.mock.calls.map(([text]) => text)).toEqual(['αβα', 'α', 'β']);
      expect(missingLetterWarnings(builder).map((warning) => warning.message))
        .toEqual(['No letter shape for "α", "β" in an inline text: each is drawn as an empty box.']);
    });
  });

  describe('when the function draws a letter and not the whole run', () => {
    const drawGamma = (text) => (text === 'Γ' ? SQUARE : null);

    it('stands its ink a letter gap after the box of the letter before it', () => {
      const builder = builtWith(drawGamma, '!aΓa!');
      const [letter, drawn] = charactersOf(builder);
      expect(drawn.x - endOf(letter)).toBeCloseTo(LETTER_GAP, 10);
      expect(letter.width).toBeCloseTo(layoutTextRun('a', TEXT_EM_SIZE).box.right - layoutTextRun('a', TEXT_EM_SIZE).box.left, 10);
      expect(builder.svgCode).toContain(`M${parseFloat(drawn.x.toFixed(4))},14h3v2h-3z`);
    });

    it('stands the letter after it a letter gap from its ink', () => {
      const builder = builtWith(drawGamma, '!aΓa!');
      const [, drawn, after] = charactersOf(builder);
      expect(drawn.width).toBe(3);
      expect(after.x - endOf(drawn)).toBeCloseTo(LETTER_GAP, 10);
    });

    it('reports no letter as missing, and draws no box', () => {
      const builder = builtWith(drawGamma, '!aΓa!');
      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).not.toContain('h2v4h-2z');
    });

    it('draws a box for the letter the function has no drawing for, and names that letter alone', () => {
      const builder = builtWith(drawGamma, '!Γε!');
      expect(builder.svgCode).toContain('d="M0,14h3v2h-3z"');
      expect(builder.svgCode).toContain('<path d="M3.764,12h2v4h-2z"/>');
      expect(missingLetterWarnings(builder).map((warning) => warning.message))
        .toEqual(['No letter shape for "ε" in an inline text: each is drawn as an empty box.']);
    });
  });

  describe('when the function is taken away again', () => {
    it('draws the boxes again, and reports the letters', () => {
      const without = new BlissSVGBuilder('!Γεια!/B313{Γεια}');
      builtWith(drawSquare, '!Γεια!/B313{Γεια}');
      const after = builtWith(null, '!Γεια!/B313{Γεια}');
      expect(after.svgCode).toBe(without.svgCode);
      expect(missingLetterWarnings(after)).toHaveLength(2);
    });

    it('leaves a picture built with it as it was built', () => {
      const builder = builtWith(drawSquare, '!Γεια!');
      BlissSVGBuilder.setTextDrawer(null);
      expect(builder.svgCode).toContain('d="M0.618,14h3v2h-3z"');
      expect(builder.warnings).toEqual([]);
    });
  });

  describe('when nothing can draw a letter', () => {
    it('has a warning code of its own for it, reported by the inline text and by the caption that hold such a letter', () => {
      // pins the name: the union and the registry are compared with each
      // other elsewhere, so the code could leave both unnoticed
      expect(WARNING_CODES.MISSING_LETTER_SHAPES).toBe('MISSING_LETTER_SHAPES');
      const reporting = TEXT_INPUTS.filter((input) =>
        new BlissSVGBuilder(input).warnings.some((warning) => warning.code === 'MISSING_LETTER_SHAPES'));
      expect(reporting).toEqual(['!Γεια!', 'B313{Γεια}']);
    });
  });
});
