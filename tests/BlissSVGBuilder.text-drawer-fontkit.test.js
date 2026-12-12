import { describe, it, expect, vi, afterEach } from 'vitest';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { TEXT_EM_SIZE, WARNING_CODES } from '../src/lib/bliss-constants.js';
import { layoutTextRun } from '../src/lib/bliss-text-run.js';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';
import { textDrawerFrom } from './fixtures/text-drawer-recipe.js';

/**
 * Pins the recipe for a text drawer built on a font file, the one the docs
 * show (`fixtures/text-drawer-recipe.js`): read with `fontkit`, from the font
 * the built-in letters come from (Liberation Sans 2.1.5), it draws what the
 * builder draws itself and what the builder has no shapes for.
 *
 * Covers:
 * - The size and the baseline a drawer is asked in: the recipe's letters are
 *   the size of the built-in ones and stand where they stand.
 * - A text with no built-in shapes drawn whole by the recipe, in an inline
 *   text and in a caption, with no box and no warning.
 * - The letters of a text the recipe draws whole stand where the built-in
 *   letters stand in a text of their own: both are the font's own spacing.
 * - A text in a script the font lacks: the recipe answers null, and the
 *   picture keeps its boxes and its warning.
 * - The recipe answers only path commands a drawer may use.
 * - A long text: every letter stands where the font itself puts it in the
 *   run, and the recipe is asked for no part longer than sixteen letters.
 *
 * Does NOT cover:
 * - What a build does with any drawer, see
 *   `BlissSVGBuilder.text-drawer.test.js`.
 * - What counts as a sound answer, see
 *   `bliss-text-run.guarded-drawer.test.js`.
 * - Pairs the builder kerns by a rule of its own and the font does not
 *   kern (a capital before an accented letter, as in "Tö"), and pairs the
 *   font kerns and the builder does not (Cyrillic): such letters stand
 *   apart by the pair's kerning in the two drawings. Open, in the backlog.
 */

const FONT_FILE = fileURLToPath(new URL('./fixtures/fonts/LiberationSans-Regular.ttf', import.meta.url));

// The recipe is the file the docs show, so the two cannot drift apart.
const font = fontkit.openSync(FONT_FILE);
const drawText = textDrawerFrom(font);

const sidesOf = (path) => {
  const { minX, maxX, minY, maxY } = pathInkBounds(path);
  return { width: maxX - minX, height: maxY - minY, top: minY, bottom: maxY };
};
const recipeLetter = (letter) => sidesOf(drawText(letter, TEXT_EM_SIZE).path);
const builtInLetter = (letter) => sidesOf(layoutTextRun(letter, TEXT_EM_SIZE).pieces[0].d);
const builtWith = (drawer, input) => {
  BlissSVGBuilder.setTextDrawer(drawer);
  return new BlissSVGBuilder(input);
};
const missingLetterWarnings = (builder) =>
  builder.warnings.filter((warning) => warning.code === WARNING_CODES.MISSING_LETTER_SHAPES);

afterEach(() => BlissSVGBuilder.setTextDrawer(null));

describe('BlissSVGBuilder text drawer fontkit', () => {
  describe('when the recipe draws a letter the builder has a shape for', () => {
    it('reads the font the built-in letters come from', () => {
      expect([font.fullName, font.version, font.unitsPerEm]).toEqual(['Liberation Sans', 'Version 2.1.5', 2048]);
    });

    it.each(['K', 'a', 'r', 'l'])('draws %s as wide and as tall as the built-in letter, at the size of the built-in letters', (letter) => {
      const recipe = recipeLetter(letter);
      const builtIn = builtInLetter(letter);
      expect(Math.abs(recipe.width - builtIn.width)).toBeLessThan(0.01);
      expect(Math.abs(recipe.height - builtIn.height)).toBeLessThan(0.01);
    });

    it.each(['K', 'a', 'r', 'l'])('stands %s where the built-in letter stands, less the hair a built-in letter is lifted', (letter) => {
      // note: a built-in letter is drawn a hair above where the font puts it
      // (0.015, and a hundredth more in the data of a to z), so the recipe's
      // letter is the lower of the two, by less than 0.03
      const recipe = recipeLetter(letter);
      const builtIn = builtInLetter(letter);
      expect(recipe.top - builtIn.top).toBeGreaterThan(0);
      expect(recipe.top - builtIn.top).toBeLessThan(0.03);
      expect(recipe.bottom - builtIn.bottom).toBeGreaterThan(0);
      expect(recipe.bottom - builtIn.bottom).toBeLessThan(0.03);
    });

    it('is not asked for a text the built-in letters draw', () => {
      const drawer = vi.fn(drawText);
      builtWith(drawer, '!Karl!').svgCode;
      expect(drawer).not.toHaveBeenCalled();
    });
  });

  describe('when the recipe draws a text the builder has no shapes for', () => {
    it('draws the four letters of an inline text whole, with no box and no warning', () => {
      const drawer = vi.fn(drawText);
      const builder = builtWith(drawer, '!Γεια!');
      expect(font.layout('Γεια').glyphs).toHaveLength(4);
      // asked for the run first, then for what places each letter in it: the
      // text through the letter and the letter alone, each once
      expect(drawer.mock.calls).toEqual(['Γεια', 'Γ', 'Γε', 'Γει', 'ε', 'ι', 'α'].map((text) => [text, TEXT_EM_SIZE]));
      expect(builder.elements.children[0].children.map((character) => character.char)).toEqual(['Γ', 'ε', 'ι', 'α']);
      expect(builder.svgCode.match(/<path stroke="none"/g)).toHaveLength(1);
      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).not.toContain('h2v4h-2z');
    });

    it('gives the inline text the room of the advance the recipe answered, less the cut at each end', () => {
      const builder = builtWith(drawText, '!Γεια!');
      const characters = builder.elements.children[0].children;
      const last = characters[3];
      expect(characters[0].x).toBe(0);
      expect(last.x + last.width).toBeCloseTo(drawText('Γεια', TEXT_EM_SIZE).advance - 2 * (136 / 356), 10);
    });

    it('stands each letter where the font draws it in the run, in the order written', () => {
      const starts = builtWith(drawText, '!Γεια!').elements.children[0].children.map((character) => character.x);
      const throughLess = (count, letter) => drawText('Γεια'.slice(0, count), TEXT_EM_SIZE).advance - drawText(letter, TEXT_EM_SIZE).advance;
      expect(starts[1]).toBeCloseTo(throughLess(2, 'ε'), 10);
      expect(starts[2]).toBeCloseTo(throughLess(3, 'ι'), 10);
      expect(starts[3]).toBeCloseTo(throughLess(4, 'α'), 10);
      expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    });

    // The text is drawn by the recipe once it holds a letter with no
    // built-in shape (λ, which the font has), and by the built-in letters
    // without it.
    it.each(['Karl', 'AVATAR', 'fjord', 'my name', 'To Wy.'])('stands the letters of %s where the built-in letters of the same text stand', (word) => {
      const boxesOf = (builder) => builder.elements.children[0].children.map(({ x, width }) => [x, width]);
      const builtIn = boxesOf(new BlissSVGBuilder(`!${word}!`));
      const drawer = vi.fn(drawText);
      const drawn = boxesOf(builtWith(drawer, `!${word}λ!`)).slice(0, builtIn.length);
      expect(drawer).toHaveBeenCalledWith(`${word}λ`, TEXT_EM_SIZE);
      builtIn.forEach(([x, width], index) => {
        expect(drawn[index][0]).toBeCloseTo(x, 6);
        expect(drawn[index][1]).toBeCloseTo(width, 6);
      });
    });

    it('lays the letters of a run side by side', () => {
      const lettersTogether = ['Γ', 'ε', 'ι', 'α']
        .reduce((sum, letter) => sum + recipeLetter(letter).width, 0);
      expect(sidesOf(drawText('Γεια', TEXT_EM_SIZE).path).width).toBeGreaterThan(lettersTogether);
    });

    it('answers the advance the font gives the run, at the size asked for', () => {
      const inFontUnits = font.layout('Γεια').advanceWidth;
      expect(drawText('Γεια', TEXT_EM_SIZE).advance).toBeCloseTo(inFontUnits * TEXT_EM_SIZE / 2048, 10);
      expect(drawText('Γεια', 3.4).advance).toBeCloseTo(inFontUnits * 3.4 / 2048, 10);
    });

    it('draws a caption at the size of the caption, with no warning', () => {
      const drawer = vi.fn(drawText);
      const builder = builtWith(drawer, 'B313{Γεια}');
      expect(drawer.mock.calls).toEqual([['Γεια', 3.4]]);
      expect(builder.warnings).toEqual([]);
    });

    it('draws a text that mixes letters with and without built-in shapes whole', () => {
      const drawer = vi.fn(drawText);
      const builder = builtWith(drawer, '!Karl Γεια!');
      // the run first, then the parts of it that place its nine letters, each once
      const asked = drawer.mock.calls.map(([text]) => text);
      expect(drawer.mock.calls[0]).toEqual(['Karl Γεια', TEXT_EM_SIZE]);
      expect(new Set(asked).size).toBe(asked.length);
      expect(asked).toHaveLength(17);
      expect(asked.every((text) => 'Karl Γεια'.startsWith(text) || [...'Karl Γεια'].includes(text))).toBe(true);
      expect(drawer.mock.calls.every(([, size]) => size === TEXT_EM_SIZE)).toBe(true);
      // K, a, r and l are drawn by the recipe with the rest: one path, no built-in outline beside it
      expect(builder.svgCode.match(/<path stroke="none"/g)).toHaveLength(1);
      expect(builder.elements.children[0].children).toHaveLength(9);
      expect(builder.warnings).toEqual([]);
    });

    it('answers only lines and curves a drawer may answer', () => {
      const letters = new Set(drawText('Karl Γεια ß@ Жд', 5).path.match(/[A-Za-z]/g));
      expect([...letters].sort()).toEqual(['L', 'M', 'Q', 'Z']);
    });
  });

  describe('when the recipe draws a long text', () => {
    // 160 letters in 22 words, which the font kerns and the builder has no shapes for
    const PROSE = 'Όλοι οι άνθρωποι γεννιούνται ελεύθεροι και ίσοι στην αξιοπρέπεια και τα δικαιώματα. Είναι προικισμένοι με λογική και συνείδηση, και οφείλουν να συμπεριφέρονται.';

    it('stands each letter where the font itself puts it in the run', () => {
      const starts = builtWith(drawText, `!${PROSE}!`).elements.children[0].children.map((character) => character.x);
      const advances = font.layout(PROSE).positions.map(({ xAdvance }) => xAdvance * TEXT_EM_SIZE / 2048);
      const inTheFont = advances.map((_, index) => advances.slice(0, index).reduce((sum, advance) => sum + advance, 0));
      expect(starts).toHaveLength([...PROSE].length);
      expect(starts).toEqual(inTheFont.map((place) => expect.closeTo(place, 8)));
    });

    it('asks for no part of the text longer than sixteen letters, and for each part once', () => {
      const drawer = vi.fn(drawText);
      builtWith(drawer, `!${PROSE}!`).svgCode;
      const parts = drawer.mock.calls.map(([text]) => text).filter((text) => text !== PROSE);
      expect(Math.max(...parts.map((text) => [...text].length))).toBe(16);
      expect(new Set(parts).size).toBe(parts.length);
    });

    // pins the cost: the whole text through each letter is over 12,000 letters
    it('asks for fewer letters than ten times the length of the text', () => {
      const drawer = vi.fn(drawText);
      builtWith(drawer, `!${PROSE}!`).svgCode;
      const lettersAsked = drawer.mock.calls.reduce((sum, [text]) => sum + [...text].length, 0);
      expect(lettersAsked).toBeLessThan(10 * [...PROSE].length);
    });
  });

  describe('when the font lacks the script of a text', () => {
    it.each(['你好', 'สวัสดี', 'a你'])('answers null for %s', (text) => {
      expect(drawText(text, 3.4)).toBeNull();
    });

    it('leaves the boxes and the warning in the picture', () => {
      const builder = builtWith(drawText, '!你好!');
      expect(builder.svgCode).toContain('<path d="M0,12h2v4h-2zM2.764,12h2v4h-2z"/>');
      expect(missingLetterWarnings(builder).map((warning) => warning.message))
        .toEqual(['No letter shape for "你", "好" in an inline text: each is drawn as an empty box.']);
    });

    it('draws the letters it has and a box for each it lacks, in one text', () => {
      const builder = builtWith(drawText, '!Γ你!');
      expect(builder.svgCode).toContain('h2v4h-2z');
      expect(missingLetterWarnings(builder).map((warning) => warning.message))
        .toEqual(['No letter shape for "你" in an inline text: each is drawn as an empty box.']);
    });
  });
});
