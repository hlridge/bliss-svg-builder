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
 * - A text in a script the font lacks: the recipe answers null, and the
 *   picture keeps its boxes and its warning.
 * - The recipe answers only path commands a drawer may use.
 *
 * Does NOT cover:
 * - What a build does with any drawer, see
 *   `BlissSVGBuilder.text-drawer.test.js`.
 * - What counts as a sound answer, see
 *   `bliss-text-run.guarded-drawer.test.js`.
 * - Letter spacing against the built-in letters: a font spaces its own run,
 *   and the builder spaces its own letters by rules of its own.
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
      expect(drawer.mock.calls).toEqual([['Γεια', TEXT_EM_SIZE]]);
      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).not.toContain('h2v4h-2z');
    });

    it('gives the inline text the room of the ink the recipe drew', () => {
      const builder = builtWith(drawText, '!Γεια!');
      const [text] = builder.elements.children[0].children;
      expect(text.width).toBeCloseTo(sidesOf(drawText('Γεια', TEXT_EM_SIZE).path).width, 10);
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
      expect(drawer.mock.calls).toEqual([['Karl Γεια', TEXT_EM_SIZE]]);
      expect(builder.warnings).toEqual([]);
    });

    it('answers only lines and curves a drawer may answer', () => {
      const letters = new Set(drawText('Karl Γεια ß@ Жд', 5).path.match(/[A-Za-z]/g));
      expect([...letters].sort()).toEqual(['L', 'M', 'Q', 'Z']);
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
