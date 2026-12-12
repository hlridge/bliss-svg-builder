import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { layoutTextRun } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';

/**
 * Pins the tree an inline text makes: one character for each letter, in one
 * word, whichever way the letters were written.
 *
 * Covers:
 * - `!Karl!` as four letter characters, each holding one part, the letter;
 *   a space, an apostrophe and a full stop as letters of the same word.
 * - A letter as a reader takes it (a base with its combining mark is one).
 * - What is written around a text: a character bracket, a part bracket, a
 *   position, a head mark, a caption block, a `;;` list, a kerning marker.
 * - Which options go on every letter and which on the first only.
 * - A text in a part: one letter draws, several letters are refused.
 * - `!K!/!a!/!r!/!l!` and `!Karl!` as the same tree and picture, and the
 *   picture of `XKarl`.
 * - A text with a letter that has no built-in shape staying one character,
 *   and one such letter alone reporting the letter it is.
 *
 * Does NOT cover:
 * - How a text is scanned, see `bliss-text-scanner.rules.test.js`.
 * - A definition whose code string is a text, see
 *   `BlissSVGBuilder.text-letter-definitions.test.js`.
 * - The string and object saves of letters, see
 *   `BlissSVGBuilder.text-letter-saves.test.js`.
 * - What is reported once for a text of several letters (a line break, a
 *   misplaced caption), see `BlissSVGBuilder.text-letter-reports.test.js`.
 * - Letters through the API, see `ElementHandle.parity.test.js`.
 * - Where the letters of a run stand, see `bliss-text-run.letter-space.test.js`.
 */

const E_WITH_COMBINING_ACUTE = 'é';
const E_ACUTE = 'é';
const LAMBDA = 'λ';

const build = (input) => new BlissSVGBuilder(input);
const charsOf = (input) => build(input).groups.flatMap((group) => group.children);
const lettersOf = (input) => charsOf(input).map((character) => character.char);
const glyphsOf = (input) => build(input).toJSON().groups[0].glyphs;
const warningsOf = (input) => build(input).warnings.map(({ code, source }) => ({ code, source }));
const pathsOf = (input) => [...build(input).svgCode.matchAll(/ d="([^"]*)"/g)].map(([, d]) => d);
const viewBoxOf = (input) => /viewBox="([^"]*)"/.exec(build(input).svgCode)[1];
// Where each letter of a run of built-in letters stands from the first one.
const runStarts = (text) => {
  const { letters } = layoutTextRun(text, TEXT_EM_SIZE);
  return letters.map((letter) => letter.x - letters[0].x);
};

describe('BlissSVGBuilder text letters', () => {
  describe('when a text of built-in letters is written', () => {
    it('reads !Karl! as four characters in one word', () => {
      const builder = build('!Karl!');
      expect(builder.groups).toHaveLength(1);
      expect(lettersOf('!Karl!')).toEqual(['K', 'a', 'r', 'l']);
      expect(builder.warnings).toEqual([]);
    });

    it('gives each letter character one part, the letter', () => {
      expect(glyphsOf('!Karl!')).toEqual([
        { parts: [{ text: 'K' }] }, { parts: [{ text: 'a' }] }, { parts: [{ text: 'r' }] }, { parts: [{ text: 'l' }] },
      ]);
    });

    it('reports each letter as a text, an external glyph and no code name', () => {
      for (const character of charsOf('!Karl!')) {
        expect(character.isText).toBe(true);
        expect(character.isExternalGlyph).toBe(true);
        expect(character.codeName).toBe('');
      }
    });

    it('reports the same on the handle of a letter, and nothing of it on the handle of its part', () => {
      const letter = build('!Karl!').group(0).glyph(1);
      expect([letter.char, letter.isText, letter.isExternalGlyph, letter.codeName]).toEqual(['a', true, true, '']);
      expect([letter.part(0).char, letter.part(0).isText, letter.part(0).codeName]).toEqual(['', false, '']);
    });

    it('stands the letters where the run routine puts them', () => {
      const xs = charsOf('!Karl!').map((character) => character.x);
      runStarts('Karl').forEach((start, index) => expect(xs[index]).toBeCloseTo(start, 10));
    });

    it('reads a space inside a text as a letter of the same word', () => {
      expect(build('!Hi there!').groups).toHaveLength(1);
      expect(lettersOf('!Hi there!')).toEqual(['H', 'i', ' ', 't', 'h', 'e', 'r', 'e']);
    });

    it.each([
      ["!don't!", ['d', 'o', 'n', "'", 't']],
      ['!a.b!', ['a', '.', 'b']],
      ['! a!', [' ', 'a']],
      ['!a !', ['a', ' ']],
    ])('reads %s as the letters %j', (input, letters) => {
      expect(lettersOf(input)).toEqual(letters);
    });

    it('writes no path for a space letter, so the line before it runs on into the line after', () => {
      const svg = build('B313/! !/B313').svgCode;
      expect(svg.match(/<path /g)).toHaveLength(1);
      expect(svg).not.toContain('d=""');
      expect(svg).not.toContain('stroke="none"');
    });

    it('makes the first letter the head of the word, as XKarl does', () => {
      expect(charsOf('!Karl!').map((character) => character.isHeadGlyph)).toEqual([true, false, false, false]);
    });
  });

  describe('when a letter is written as a base and a combining mark', () => {
    it('reads the two as one character that reports the letter as written', () => {
      expect(lettersOf(`!caf${E_WITH_COMBINING_ACUTE}!`)).toEqual(['c', 'a', 'f', E_WITH_COMBINING_ACUTE]);
    });

    it('draws the composed letter', () => {
      expect(pathsOf(`!${E_WITH_COMBINING_ACUTE}!`)).toEqual(pathsOf(`!${E_ACUTE}!`));
      expect(pathsOf(`!${E_WITH_COMBINING_ACUTE}!`)).toEqual(pathsOf(`X${E_ACUTE}`));
    });

    it('kerns a pair by the letter as drawn', () => {
      // pins the lookup by the composed letter: a table lists the e with its accent as one key
      const composed = charsOf(`!T${E_ACUTE}!`).map((character) => character.x);
      const combining = charsOf(`!T${E_WITH_COMBINING_ACUTE}!`).map((character) => character.x);
      expect(combining).toEqual(composed);
      expect(composed[1]).toBeCloseTo(runStarts(`T${E_ACUTE}`)[1], 10);
    });
  });

  describe('when a text holds a letter with no built-in shape', () => {
    it('reads the text as one character for each letter, as any text', () => {
      expect(glyphsOf(`!K${LAMBDA}!`)).toEqual([{ parts: [{ text: 'K' }] }, { parts: [{ text: LAMBDA }] }]);
      expect(lettersOf(`!K${LAMBDA}!`)).toEqual(['K', LAMBDA]);
    });

    it('reports the letter of a text that is that one letter, whatever draws it', () => {
      expect(lettersOf(`!${LAMBDA}!`)).toEqual([LAMBDA]);
      expect(lettersOf(`!a!/!${LAMBDA}!`)).toEqual(['a', LAMBDA]);
      expect(glyphsOf(`!${LAMBDA}!`)).toEqual([{ parts: [{ text: LAMBDA }] }]);
    });

    it('gives such a letter no kerning table in the deep JSON, where a built-in letter has one', () => {
      // pins that a letter with no built-in shape brings no table at all,
      // not an empty one; survived the mutant hand-check without this
      const deepGlyphOf = (input) => build(input).toJSON({ deep: true }).groups[0].glyphs[0];
      expect(Object.keys(deepGlyphOf(`!${LAMBDA}!`))).toEqual(['parts', 'isExternalGlyph', 'char']);
      expect(Object.keys(deepGlyphOf('!a!'))).toEqual(['parts', 'isExternalGlyph', 'char', 'kerningRules']);
    });

    it('kerns nothing by such a letter, before a built-in letter and after one', () => {
      // pins that the letter brings no kerning table: the pair stands the
      // letter gap apart whichever side the built-in letter is on
      const [first, second] = charsOf(`!${LAMBDA}!/!V!`);
      expect(second.x - first.x - first.width).toBeCloseTo(272 / 356, 6);
      const [builtIn, boxed] = charsOf(`!V!/!${LAMBDA}!`);
      expect(boxed.x - builtIn.x - builtIn.width).toBeCloseTo(272 / 356, 6);
    });

    it('reports such a letter with its built-in neighbours, as the one text the run is', () => {
      // pins that a run of letter characters is every letter, whatever
      // draws it: the line break and the letter with no shape are each
      // reported for the three letters together
      const LINE_BREAK = String.fromCharCode(10);
      expect(warningsOf(`!a!/!${LINE_BREAK}!/!${LAMBDA}!`)).toEqual([
        { code: 'UNSUPPORTED_LINE_BREAK', source: `!a${LINE_BREAK}${LAMBDA}!` },
        { code: 'MISSING_LETTER_SHAPES', source: `!a${LINE_BREAK}${LAMBDA}!` },
      ]);
    });
  });

  describe('when a character bracket is written before a text', () => {
    it('sets a colour on every letter', () => {
      expect(glyphsOf('[color=red]!Karl!').map((glyph) => glyph.options)).toEqual(
        [{ color: 'red' }, { color: 'red' }, { color: 'red' }, { color: 'red' }]);
    });

    it('moves every letter down by a y', () => {
      expect(glyphsOf('[y=3]!Karl!').map((glyph) => glyph.y)).toEqual([3, 3, 3, 3]);
    });

    it('puts an x before the first letter only, so the block moves', () => {
      expect(glyphsOf('[x=2;y=3]!Karl!').map((glyph) => [glyph.x, glyph.y])).toEqual(
        [[2, 3], [undefined, 3], [undefined, 3], [undefined, 3]]);
      const moved = charsOf('[x=2]!Karl!').map((character) => character.x);
      runStarts('Karl').forEach((start, index) => expect(moved[index]).toBeCloseTo(start + (index > 0 ? 2 : 0), 10));
    });

    it.each([
      ['[relative-kerning=-1]!Karl!', { relativeKerning: -1 }],
      ['[absolute-kerning=1]!Karl!', { absoluteKerning: 1 }],
      ['[id=a]!Karl!', { id: 'a' }],
      ['[caption=hi]!Karl!/B313', { caption: 'hi' }],
      ['[relativeKerning=-1]!Karl!', { relativeKerning: -1 }],
      ['[ID=a]!Karl!', { id: 'a' }],
    ])('keeps the option of %s on the first letter only', (input, options) => {
      expect(glyphsOf(input).slice(0, 4).map((glyph) => glyph.options)).toEqual([options, undefined, undefined, undefined]);
    });

    it('names the first letter only by a key, so no key is written twice', () => {
      expect(charsOf('[key=k]!Karl!').map((character) => character.key === 'k')).toEqual([true, false, false, false]);
      expect(build('[key=k]!Karl!').warnings).toEqual([]);
    });

    it('keeps an option that styles beside one that names, each where it goes', () => {
      expect(glyphsOf('[color=red;id=a;x=2]!ab!')).toEqual([
        { parts: [{ text: 'a' }], options: { color: 'red', id: 'a' }, x: 2 },
        { parts: [{ text: 'b' }], options: { color: 'red' } },
      ]);
    });

    it('reports a second bracket once, whatever the number of letters', () => {
      expect(warningsOf('[color=red][color=blue]!Karl!')).toEqual(
        [{ code: 'MULTIPLE_OPTION_BRACKETS', source: '[color=blue]' }]);
      expect(glyphsOf('[color=red][color=blue]!Karl!').map((glyph) => glyph.options.color)).toEqual(
        ['red', 'red', 'red', 'red']);
    });

    it.each([
      ['[margin=2]!Karl!', 'MISPLACED_GLOBAL_OPTION', 'margin=2'],
      ['[y=abc]!Karl!', 'MALFORMED_COORDINATES', 'y=abc'],
      ['[margin=2]>!Karl!', 'MISPLACED_GLOBAL_OPTION', 'margin=2'],
    ])('reports what the bracket of %s cannot hold once, whatever the number of letters', (input, code, source) => {
      expect(warningsOf(input)).toEqual([{ code, source }]);
    });
  });

  describe('when a part bracket is written before a text', () => {
    it('sets its option on the one part of every letter', () => {
      expect(glyphsOf('[color=red]>!Karl!').map((glyph) => glyph.parts)).toEqual([
        [{ text: 'K', options: { color: 'red' } }], [{ text: 'a', options: { color: 'red' } }],
        [{ text: 'r', options: { color: 'red' } }], [{ text: 'l', options: { color: 'red' } }],
      ]);
      expect(build('[color=red]>!Karl!').warnings).toEqual([]);
    });

    it('draws [color=red]>!Karl! as [color=red]!Karl! is drawn', () => {
      expect(pathsOf('[color=red]>!Karl!')).toEqual(pathsOf('[color=red]!Karl!'));
    });

    it('puts an x of the bracket on the first letter alone, so the block moves', () => {
      expect(glyphsOf('[x=2]>!ab!').map((glyph) => glyph.parts)).toEqual([[{ text: 'a', x: 2 }], [{ text: 'b' }]]);
      expect(build('[x=2]>!ab!').warnings).toEqual([]);
      expect(pathsOf('[x=2]>!ab!')).toEqual(pathsOf('!ab!:2'));
    });
  });

  describe('when a position is written after a text', () => {
    it('puts the x on the first letter and the y on every letter', () => {
      expect(glyphsOf('!Karl!:2,3').map((glyph) => glyph.parts[0])).toEqual([
        { text: 'K', x: 2, y: 3 }, { text: 'a', y: 3 }, { text: 'r', y: 3 }, { text: 'l', y: 3 },
      ]);
    });

    it('moves the block and keeps the spacing of its letters', () => {
      const moved = charsOf('!Karl!:2,3').map((character) => character.children[0].x);
      runStarts('Karl').forEach((start, index) => expect(moved[index]).toBeCloseTo(start + 2, 10));
    });

    it('puts an x alone on the first letter and leaves the others as written', () => {
      expect(glyphsOf('!Karl!:2').map((glyph) => glyph.parts[0])).toEqual(
        [{ text: 'K', x: 2 }, { text: 'a' }, { text: 'r' }, { text: 'l' }]);
    });

    it('puts a y alone on every letter', () => {
      expect(glyphsOf('!ab!:,3').map((glyph) => glyph.parts[0])).toEqual([{ text: 'a', y: 3 }, { text: 'b', y: 3 }]);
    });

    it('reports a position that cannot be read once, quoting the text as written', () => {
      expect(warningsOf('!Karl!:abc')).toEqual([{ code: 'MALFORMED_COORDINATES', source: '!Karl!:abc' }]);
    });
  });

  describe('when a mark of the word is written after a text', () => {
    it('marks the last letter as the head with ^', () => {
      expect(charsOf('!Karl!^').map((character) => character.isHeadGlyph)).toEqual([false, false, false, true]);
      expect(build('!Karl!^').warnings).toEqual([]);
    });

    it('keeps a position and a head mark together', () => {
      expect(glyphsOf('!ab!:2,3^')).toEqual([
        { parts: [{ text: 'a', x: 2, y: 3 }] }, { parts: [{ text: 'b', y: 3 }], isHeadGlyph: true },
      ]);
    });

    it('reads a caption block as the caption of the word', () => {
      const [word] = build('!Karl!{hi}').toJSON().groups;
      expect(word.options).toEqual({ caption: 'hi' });
      expect(word.glyphs).toHaveLength(4);
      expect(build('!Karl!{hi}').warnings).toEqual([]);
    });

    it('reads a ;; list as the indicator of the word, placed on its head letter', () => {
      const [word] = build('!Karl!;;B81').toJSON().groups;
      expect(word.wordIndicators).toEqual({ codes: ['B81'], stripSemantic: false });
      expect(word.glyphs).toHaveLength(4);
      expect(charsOf('!Karl!;;B81').map((character) => character.children.length)).toEqual([2, 1, 1, 1]);
      expect(pathsOf('!Karl!;;B81')).toEqual(pathsOf('XKarl;;B81'));
    });

    it('gives a kerning marker before the text to the first letter', () => {
      expect(glyphsOf('RK:-1/!Karl!').map((glyph) => glyph.options)).toEqual(
        [{ relativeKerning: -1 }, undefined, undefined, undefined]);
    });

    it('reads a lone ; after the text as nothing', () => {
      expect(glyphsOf('!ab!;')).toEqual(glyphsOf('!ab!'));
      expect(build('!ab!;').warnings).toEqual([]);
    });
  });

  describe('when a part follows a text', () => {
    it('refuses a text of several letters as a word in a part', () => {
      expect(warningsOf('!Karl!;B81')).toEqual([{ code: 'WORD_AS_PART', source: '!Karl!' }]);
      expect(pathsOf('!Karl!;B81').join('')).toBe('');
    });

    it('leaves the refused character a text that is no letter: no char, not spaced as one', () => {
      const [refused] = charsOf('!Karl!;B81');
      expect([refused.isText, refused.isExternalGlyph, refused.char]).toEqual([true, false, '']);
    });

    it('draws a text of one letter with its part, as Xa;B81 is drawn', () => {
      expect(build('!a!;B81').warnings).toEqual([]);
      expect(pathsOf('!a!;B81')).toEqual(pathsOf('Xa;B81'));
      expect(lettersOf('!a!;B81')).toEqual(['a']);
    });
  });

  describe('when a text stands in a later part', () => {
    it.each([
      ['H;!a!', 'H;Xa'],
      ['B313;!a!:3,0', 'B313;Xa:3,0'],
      ['!a!;!b!:3,0', 'Xa;Xb:3,0'],
      ['H;[color=red]>!a!', 'H;[color=red]>Xa'],
    ])('draws %s as %s is drawn, with no warning', (input, twin) => {
      expect(build(input).warnings).toEqual([]);
      expect(pathsOf(input)).toEqual(pathsOf(twin));
      expect(viewBoxOf(input)).toBe(viewBoxOf(twin));
    });

    it('spaces a character of a letter and another base part as a Bliss character', () => {
      const [fused] = charsOf('H;!a!');
      expect(fused.isExternalGlyph).toBe(false);
      expect(fused.char).toBe('');
    });

    it.each([
      ['H;!ab!', '!ab!'],
      [`H;!a${LAMBDA}!`, `!a${LAMBDA}!`],
    ])('refuses %s as a word in a part, quoting the text as written', (input, source) => {
      expect(warningsOf(input)).toEqual([{ code: 'WORD_AS_PART', source }]);
      expect(pathsOf(input).join('')).toBe('');
    });
  });

  describe('when the letters are written apart', () => {
    it('reads !K!/!a!/!r!/!l! as the tree of !Karl!', () => {
      expect(build('!K!/!a!/!r!/!l!').toJSON()).toEqual(build('!Karl!').toJSON());
    });

    it('draws !K!/!a!/!r!/!l! as !Karl! is drawn', () => {
      expect(build('!K!/!a!/!r!/!l!').svgCode).toBe(build('!Karl!').svgCode);
    });

    it.each([
      ['!Karl!', 'XKarl'],
      ['!AVA!', 'XAVA'],
      ['B313/!Karl!/B291', 'B313/XKarl/B291'],
      ['!A!/RK:-1/!V!', 'XA/RK:-1/XV'],
      ['!Karl!^', 'XKarl^'],
    ])('draws %s as %s is drawn', (input, twin) => {
      expect(pathsOf(input)).toEqual(pathsOf(twin));
      expect(viewBoxOf(input)).toBe(viewBoxOf(twin));
    });

    it('kerns a letter and a mark of the text-only table as the run does', () => {
      const xs = charsOf('!T.!').map((character) => character.x);
      expect(xs[1]).toBeCloseTo(runStarts('T.')[1], 10);
      // pins the merged table: T holds a rule for the full stop only in the text-only table
      expect(xs[1]).toBeLessThan(charsOf('!T!').at(0).width + 272 / 356);
    });
  });
});
