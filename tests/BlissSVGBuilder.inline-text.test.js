import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';
import { layoutTextRun } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { flattenLetterPath } from './utils/flatten-path.js';

/**
 * Pins the picture an inline text (`!Karl!`) makes: its letters, one
 * character each, standing together by the box of their run (the room the
 * same X letters take) and drawn with the built-in letter shapes; a text
 * with a letter that has no shape is one character, an empty box for each
 * such letter.
 *
 * Covers:
 * - Where the text stands beside its neighbours (a character gap from its
 *   box on either side, a word gap between words, a letter gap from an X
 *   letter).
 * - The same letter shapes and distances as the X letters of the same word.
 * - What the characters report: the width of the word, each letter's top
 *   and bottom, what it is.
 * - Colour, a line width that does not touch the letters, and a background
 *   that follows the ink.
 * - A letter with no built-in shape: an empty box, and one warning for the
 *   text naming each such letter once.
 * - The marks written on a text (a head mark, a move, a kerning), side by
 *   side with an X letter, and an indicator written as a part refused.
 * - A line break drawn as a space, `external-glyph-space` leaving the text
 *   alone, a text inside a definition, a text read back from a save.
 *
 * Does NOT cover:
 * - How `!...!` is read and stored, see `BlissParser.inline-text.test.js`
 *   and `BlissSVGBuilder.inline-text-storage.test.js`.
 * - The layout of the run itself, see `bliss-text-run.test.js`.
 * - A text drawer or a browser drawing the letters (later work).
 */

const CUSTOM = { INLINETEXTNAME: { codeString: '!Karl!' }, INLINETEXTWORD: { codeString: 'B513/!Karl!' } };

const build = (input) => new BlissSVGBuilder(input);
const charsOf = (input) => build(input).groups.flatMap((group) => group.children);
const letterPaths = (input) =>
  [...build(input).svgCode.matchAll(/<path stroke="none" fill="([^"]*)" d="([^"]*)"/g)].map(([, fill, d]) => ({ fill, d }));
const linePaths = (input) => [...build(input).svgCode.matchAll(/<path d="([^"]*)"/g)].map(([, d]) => d);
const letterInk = (input) => pathInkBounds(letterPaths(input).map((path) => path.d).join(''));
const alignedPoints = (input) => {
  const points = letterPaths(input).flatMap((path) => flattenLetterPath(path.d));
  const left = Math.min(...points.map((point) => point.x));
  return points.map((point) => ({ x: point.x - left, y: point.y }));
};
const run = (text) => layoutTextRun(text, TEXT_EM_SIZE);
// What a text of built-in letters stands by: the font's width of the run
// less one cut at each end, as the same X letters do.
const boxWidth = (text) => run(text).letters.at(-1).x + run(text).letters.at(-1).width - run(text).letters[0].x;
const wordWidth = (input) => build(input).groups[0].width;
const missingWarnings = (input) => build(input).warnings.filter((warning) => warning.code === 'MISSING_LETTER_SHAPES');

describe('BlissSVGBuilder inline text', () => {
  beforeAll(() => {
    BlissSVGBuilder.define(CUSTOM);
  });

  afterAll(() => {
    for (const code of Object.keys(CUSTOM)) BlissSVGBuilder.removeDefinition(code);
  });

  describe('when a text stands beside a character', () => {
    it('starts its box a character gap after the character before it, its ink where the X letters\' ink starts', () => {
      // B513 is 4 wide, so the text starts at 6
      expect(charsOf('B513/!Karl!')[1].x).toBe(6);
      expect(Math.abs(letterInk('B513/!Karl!').minX - letterInk('B513/XKarl').minX)).toBeLessThan(0.00011);
      expect(build('B513/!Karl!').warnings).toEqual([]);
    });

    it('starts the character after it a character gap after the box of its letters, where it stands after the X letters', () => {
      const characters = charsOf('!Karl!/B513');
      const symbol = characters[4];
      expect(characters[0].x).toBe(0);
      expect(symbol.x).toBeCloseTo(boxWidth('Karl') + 2, 10);
      expect(symbol.x).toBeCloseTo(charsOf('XKarl/B513')[4].x, 10);
    });

    it('starts its box at the origin when it stands first, its ink where the X letters\' ink starts', () => {
      // K has 0.09 of room in its box before its ink
      expect(letterInk('!Karl!').minX).toBeCloseTo(0.09, 2);
      expect(Math.abs(letterInk('!Karl!').minX - letterInk('XKarl').minX)).toBeLessThan(0.00011);
    });

    it('stands a letter gap from an X letter on either side', () => {
      const [first, a, , l, last] = charsOf('XK/!arl!/XK');
      expect(a.x - (first.x + first.width)).toBeCloseTo(272 / 356, 10);
      expect(last.x - (l.x + l.width)).toBeCloseTo(272 / 356, 10);
    });
  });

  describe('when a text stands as a word of its own', () => {
    it('makes one word of a text that holds a space', () => {
      const { groups } = build('B313//!New York!//B291');
      expect(groups).toHaveLength(3);
      expect(groups[1].children).toHaveLength(8);
      expect(groups[1].children.every((character) => character.isText)).toBe(true);
    });

    it('keeps the word gap that any two words have', () => {
      const withText = build('B313//!New York!//B291').groups;
      const plain = build('B313//B513//B291').groups;
      expect(withText[1].x - (withText[0].x + withText[0].width)).toBe(plain[1].x - (plain[0].x + plain[0].width));
      expect(withText[2].x - (withText[1].x + withText[1].width)).toBeCloseTo(plain[2].x - (plain[1].x + plain[1].width), 10);
      expect(withText[1].width).toBeCloseTo(boxWidth('New York'), 10);
    });
  });

  describe('when comparing a text with the X letters of the same word', () => {
    it('draws the same outlines at the same distances, from the first ink', () => {
      const text = alignedPoints('!Karl!');
      const letters = alignedPoints('XKarl');
      expect(text).toHaveLength(letters.length);
      const furthest = Math.max(...text.map((point, index) =>
        Math.max(Math.abs(point.x - letters[index].x), Math.abs(point.y - letters[index].y))));
      expect(furthest).toBeLessThan(0.00021);
    });

    it('kerns a pair as the X letters are kerned', () => {
      const text = letterInk('!To!');
      const letters = letterInk('XTo');
      expect(text.maxX - text.minX).toBeCloseTo(letters.maxX - letters.minX, 3);
    });

    it('draws the text as the filled paths the X letters are drawn as, with no line', () => {
      expect(letterPaths('!Karl!')).toEqual(letterPaths('XKarl'));
      expect(linePaths('!Karl!')).toEqual([]);
    });
  });

  describe('when asking the character what it is', () => {
    it('reports the width of the run\'s box as the width of the word, the room the X letters take', () => {
      const letters = charsOf('XKarl');
      expect(wordWidth('!Karl!')).toBeCloseTo(boxWidth('Karl'), 10);
      expect(wordWidth('!Karl!')).toBeCloseTo(letters[3].x + letters[3].width, 10);
    });

    it('reports the box of a letter, 11 to 16', () => {
      const { bounds } = charsOf('!Karl!')[0];
      expect(bounds.minX).toBe(0);
      expect(bounds.minY).toBe(11);
      expect(bounds.maxY).toBe(16);
    });

    it('reports a text, no code, and the letter it is', () => {
      const [text] = charsOf('!Karl!');
      expect(text.isText).toBe(true);
      expect(text.isExternalGlyph).toBe(true);
      expect(text.codeName).toBe('');
      expect(text.char).toBe('K');
    });

    // note: each letter is a character and is cropped at its own lowest point, as an
    // X letter is: a comma reaches 16.74, a cedilla 17.22
    it.each([['!gypsy!', 17.18], ['!a,!', 16.74], ['!ça!', 17.22]])('reports the lowest point of the letters of %s, %s, as the bottom of the word', (input, bottom) => {
      expect(Math.max(...charsOf(input).map((character) => character.bounds.maxY))).toBe(bottom);
    });

    it('reports the bottom of a letter that descends as the X letter reports it', () => {
      // Q reaches 17.08
      expect(charsOf('!Q!')[0].bounds.maxY).toBe(17.08);
      expect(charsOf('!Q!')[0].bounds.maxY).toBe(charsOf('XQ')[0].bounds.maxY);
    });

    it('widens by a space written last', () => {
      const symbol = charsOf('!Hi !/B313')[3];
      expect(symbol.x).toBeCloseTo(boxWidth('Hi ') + 2, 10);
      expect(symbol.x - 2 - wordWidth('!Hi!')).toBeGreaterThan(0.834);
    });

    it('takes the width of a space for a text that holds only one', () => {
      const [text] = charsOf('! !');
      expect(text.width).toBeCloseTo(0.8343, 4);
      expect(letterPaths('! !')).toEqual([]);
      expect(build('! !').warnings).toEqual([]);
    });
  });

  describe('when the picture is cropped to its content', () => {
    it('ends the box at the earthline for a text that does not descend', () => {
      const width = parseFloat((boxWidth('Karl') + 1.5).toFixed(4));
      expect(build('[crop=auto]||!Karl!').svgCode).toContain(`viewBox="-0.75 10.25 ${width} 6.5"`);
    });

    it('ends the box at the descender line for one that does', () => {
      const width = parseFloat((boxWidth('gypsy') + 1.5).toFixed(4));
      expect(build('[crop=auto]||!gypsy!').svgCode).toContain(`viewBox="-0.75 10.25 ${width} 7.68"`);
    });
  });

  describe('when the text is coloured', () => {
    it.each([['[color=red]!Karl!'], ['[color=red]||!Karl!']])('fills the letters of %s red, with no line', (input) => {
      expect(letterPaths(input).map((path) => path.d).join('')).toBe(letterPaths('!Karl!').map((path) => path.d).join(''));
      expect(letterPaths(input).every((path) => path.fill === 'red')).toBe(true);
      expect(linePaths(input)).toEqual([]);
    });

    it('fills the letters black by default', () => {
      expect(letterPaths('!Karl!').map((path) => path.fill)).toEqual(['#000000']);
    });

    it('draws the same letters whatever the line width', () => {
      expect(letterPaths('[stroke-width=1]||!Karl!')).toEqual(letterPaths('!Karl!'));
    });
  });

  describe('when the text takes a background that follows its ink', () => {
    it('fills the letters in the paint and outlines them, as an X letter', () => {
      const [letters] = letterPaths('!Karl!');
      const svg = build('[background-area=ink;background=yellow]!Karl!').svgCode;
      expect(build('[background-area=ink;background=yellow]XK').svgCode).toContain('<path stroke-width="0.8" fill="yellow" d="M');
      const outlined = [...svg.matchAll(/<path stroke-width="0.8" fill="yellow" d="([^"]*)"\/>/g)].map(([, d]) => d);
      expect(outlined.join('')).toBe(letters.d);
      expect(svg).toContain(`<path stroke="none" fill="#000000" d="${letters.d}"/>`);
    });

    it('draws a box in the area as the line it is', () => {
      const [box] = linePaths('!aΓ!');
      const svg = build('[background-area=ink;background=yellow]!aΓ!').svgCode;
      expect(svg.split(`<path d="${box}"/>`)).toHaveLength(3);
    });
  });

  describe('when a letter has no built-in shape', () => {
    it('draws an empty box for each, a letter gap apart, on the earthline', () => {
      expect(linePaths('!Γεια!')).toEqual(['M0,12h2v4h-2zM2.764,12h2v4h-2zM5.5281,12h2v4h-2zM8.2921,12h2v4h-2z']);
      expect(letterPaths('!Γεια!')).toEqual([]);
    });

    it('draws the boxes as lines in the colour, not filled', () => {
      const svg = build('[color=red]||!Γεια!').svgCode;
      expect(svg).toContain('fill="none" stroke="red"');
      expect(svg).not.toContain('fill="red"');
    });

    it('warns once for the text, naming each letter', () => {
      const warnings = missingWarnings('!Γεια!');
      expect(warnings).toHaveLength(1);
      expect(warnings[0].source).toBe('!Γεια!');
      for (const letter of ['"Γ"', '"ε"', '"ι"', '"α"']) expect(warnings[0].message).toContain(letter);
      expect(build('!Γεια!').warnings).toHaveLength(1);
    });

    it('names a letter that comes twice once', () => {
      expect(missingWarnings('!ΓaΓ!')[0].message.split('"Γ"')).toHaveLength(2);
    });

    it('draws the letters it has and a box for the one it lacks', () => {
      expect(letterPaths('!aΓ!')).toHaveLength(1);
      expect(linePaths('!aΓ!')).toHaveLength(1);
      expect(linePaths('!aΓ!')[0]).toMatch(/^M[\d.]+,12h2v4h-2z$/);
      expect(missingWarnings('!aΓ!')).toHaveLength(1);
      expect(missingWarnings('!aΓ!')[0].message).toContain('"Γ"');
      expect(missingWarnings('!aΓ!')[0].message).not.toContain('"a"');
    });

    it('starts the box a letter gap after the box of the letter before it, as a letter character stands', () => {
      const [letter, boxed] = charsOf('!aΓ!');
      const boxLeft = parseFloat(linePaths('!aΓ!')[0].slice(1));
      expect(boxed.x - letter.x - letter.width).toBeCloseTo(272 / 356, 10);
      // the path is written to four decimals
      expect(Math.abs(boxLeft - boxed.x)).toBeLessThan(0.00006);
    });

    it('reports the box in the width, and the descender line', () => {
      const [text] = charsOf('!Γ!');
      expect(text.width).toBe(2);
      expect(text.bounds.maxY).toBe(17.18);
    });

    it('warns once for neighbouring texts, as the one run their letters are', () => {
      expect(missingWarnings('!Γ!/!Δ!').map((warning) => warning.source)).toEqual(['!ΓΔ!']);
    });

    it('warns for each text by itself where a Bliss character parts them', () => {
      expect(missingWarnings('!Γ!/B313/!Δ!').map((warning) => warning.source)).toEqual(['!Γ!', '!Δ!']);
    });

    it('does not warn for a text whose letters all have shapes', () => {
      expect(build('!Karl 1.!').warnings).toEqual([]);
    });

    it('warns again when the picture is built again', () => {
      const builder = build('!Γ!');
      expect(builder.svgCode).toBe(builder.svgCode);
      expect(builder.warnings).toHaveLength(1);
    });
  });

  describe('when the text takes a mark an X letter takes', () => {
    // note: a text of several letters is a word, and a word carries no part: the
    // indicator of a word is written with ;;
    it('refuses an indicator written as a part after a text of several letters, where one X letter takes it', () => {
      const [letter] = charsOf('XK;B81');
      const overLetter = pathInkBounds(linePaths('XK;B81')[0]);
      expect((overLetter.minX + overLetter.maxX) / 2).toBeCloseTo(letter.width / 2, 10);
      expect(build('!Karl!;B81').warnings.map((warning) => [warning.code, warning.source])).toEqual([['WORD_AS_PART', '!Karl!']]);
      expect(linePaths('!Karl!;B81')).toEqual([]);
    });

    it('draws no letter of a text that a part is written after', () => {
      expect(letterPaths('!Karl!;B81')).toEqual([]);
    });

    it('takes the head mark on its last letter without a change to the picture', () => {
      const text = charsOf('B313/!Karl!^');
      const [, letter] = charsOf('B313/XK^');
      expect(text.map((character) => character.isHeadGlyph)).toEqual([false, false, false, false, true]);
      expect(letter.isHeadGlyph).toBe(true);
      expect(build('B313/!Karl!^').svgCode).toBe(build('B313/!Karl!').svgCode);
    });

    it('moves as a block by its coordinates, as an X letter moves', () => {
      const [text, , , lastOfText, afterText] = charsOf('!Karl!:2,0/B313');
      const [letter, afterLetter] = charsOf('XK:2,0/B313');
      expect(letter.bounds.minX).toBe(2);
      expect(text.bounds.minX).toBe(2);
      expect(afterLetter.x - letter.bounds.maxX).toBe(2);
      expect(afterText.x - lastOfText.bounds.maxX).toBeCloseTo(2, 10);
      expect(Math.abs(letterInk('!Karl!:2,0/B313').minX - letterInk('XK:2,0/B313').minX)).toBeLessThan(0.00011);
    });

    it('moves down by its coordinates, as an X letter moves', () => {
      expect(letterInk('XK:0,2').minY - letterInk('XK').minY).toBeCloseTo(2, 3);
      expect(letterInk('!Karl!:0,2').minY - letterInk('!Karl!').minY).toBeCloseTo(2, 3);
      expect(letterInk('!Karl!:0,2').minX).toBeCloseTo(letterInk('!Karl!').minX, 3);
    });

    it('moves by a kerning written before it, as an X letter moves', () => {
      expect(charsOf('B313/RK:-1/XK')[1].x).toBe(9);
      expect(charsOf('B313/RK:-1/!Karl!')[1].x).toBe(9);
      expect(Math.abs(letterInk('B313/RK:-1/!Karl!').minX - letterInk('B313/RK:-1/XK').minX)).toBeLessThan(0.00011);
    });
  });

  describe('when the text holds a line break', () => {
    it('draws it as a space', () => {
      expect(letterPaths('!a\nb!')).toEqual(letterPaths('!a b!'));
      expect(wordWidth('!a\nb!')).toBe(wordWidth('!a b!'));
    });

    it('warns once that text is drawn on one line', () => {
      expect(build('!a\nb!').warnings.map((warning) => warning.code)).toEqual(['UNSUPPORTED_LINE_BREAK']);
    });
  });

  describe('when external-glyph-space is set', () => {
    it('spaces the letters of a text by it, as it spaces X letters', () => {
      const wide = wordWidth('[external-glyph-space=2]||!Karl!');
      expect(wide - wordWidth('!Karl!')).toBeCloseTo(3 * (2 - 272 / 356), 10);
    });

    it('moves an X letter beside the text', () => {
      const [letter, text] = charsOf('[external-glyph-space=2]||XK/!arl!');
      expect(text.x - (letter.x + letter.width)).toBeCloseTo(2, 10);
    });
  });

  describe('when the text is written in a definition', () => {
    it('draws the text as the input draws it', () => {
      expect(letterPaths('INLINETEXTNAME')).toEqual(letterPaths('!Karl!'));
      expect(build('INLINETEXTNAME').warnings).toEqual([]);
    });

    it('draws it beside the other characters of the definition', () => {
      expect(letterPaths('INLINETEXTWORD')).toEqual(letterPaths('B513/!Karl!'));
    });
  });

  describe('when the text is read back from a save', () => {
    it('draws the same picture from the saved object', () => {
      expect(new BlissSVGBuilder(build('B513/!Karl!').toJSON()).svgCode).toBe(build('B513/!Karl!').svgCode);
    });

    it('draws the same picture from the saved string', () => {
      expect(build(build('B513/!aΓ!').toString()).svgCode).toBe(build('B513/!aΓ!').svgCode);
    });
  });
});
