import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  BlissParser, writesOptionSeparator, writesWordIndicatorList, withoutInputWhitespace,
} from '../src/lib/bliss-parser.js';
import { TEXT_PART_CODE } from '../src/lib/bliss-constants.js';
import { letterKerningRulesOf } from '../src/lib/bliss-text-run.js';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins what the parser makes of an inline text, `!...!` written where a
 * character starts: one character for each letter, whose one part holds the
 * letter as written under the library's own code name for a text.
 *
 * Covers:
 * - The parse result of a text, alone, beside other characters and as a word
 *   of its own.
 * - Options, a position and a head marker on a text, and a text of several
 *   letters refused where a part follows it or where it stands in a part.
 * - A position after a text that cannot be read.
 * - A line break inside a text: kept, and reported once by the build, for
 *   each of the seven characters that end a line and for no other blank.
 * - A `!` that opens no text: the parse result is what it was before texts
 *   were read.
 * - Warnings that quote a word holding a text, and input that writes the
 *   library's reserved marks itself.
 * - The three exported readers of a code string on input that holds a text.
 * - A text in a definition's code string, read where the definition stands
 *   for a character or a word; a name for a text of several letters read as
 *   any name of a word is.
 *
 * Does NOT cover:
 * - Where a text opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - Saves, JSON, snapshots and handles of a text character, see
 *   `BlissSVGBuilder.inline-text-storage.test.js`.
 * - What `define()` accepts and refuses in a code string that holds a text,
 *   see `BlissSVGBuilder.definition-regions.test.js` and
 *   `BlissSVGBuilder.text-letter-definitions.test.js`.
 * - The whole tree of a text and what is written around it, see
 *   `BlissSVGBuilder.text-letters.test.js`.
 * - Drawing a text (not shipped yet).
 */
describe('BlissParser inline text', () => {
  const groupsOf = (input) => BlissParser.fromString(input).groups;
  const firstCharacterOf = (input) => groupsOf(input)[0].glyphs[0];
  const warningsOf = (input) => BlissParser.fromString(input)._parseWarnings ?? [];
  const textPart = (text, rest = {}) => ({ codeName: TEXT_PART_CODE, text, ...rest });
  const letter = (char, rest = {}) => ({
    parts: [textPart(char, rest)], isExternalGlyph: true, char, kerningRules: letterKerningRulesOf(char),
  });
  const partsOf = (input) => groupsOf(input)[0].glyphs.map((glyph) => glyph.parts);
  // Given as code points, so that none of them stands in this file unseen.
  const LINE_BREAKS = [
    ['a line feed', 0x0A], ['a vertical tab', 0x0B], ['a form feed', 0x0C], ['a carriage return', 0x0D],
    ['a next-line mark', 0x85], ['a line separator', 0x2028], ['a paragraph separator', 0x2029],
  ];
  const BLANKS_ON_ONE_LINE = [['a tab', 0x09], ['a space', 0x20], ['a no-break space', 0xA0]];

  describe('when a text stands where a character starts', () => {
    it('reads B513/!Karl! as one word of five characters, a letter of the text in each after the first', () => {
      const groups = groupsOf('B513/!Karl!');

      expect(groups).toHaveLength(1);
      expect(groups[0].glyphs).toHaveLength(5);
      expect(groups[0].glyphs.slice(1)).toEqual([letter('K'), letter('a'), letter('r'), letter('l')]);
    });

    it('keeps the whitespace written inside the text and drops it around the text', () => {
      const groups = groupsOf(' ! a b ! / B313 ');

      expect(groups[0].glyphs.slice(0, 5).map((glyph) => glyph.parts[0].text)).toEqual([' ', 'a', ' ', 'b', ' ']);
      expect(groups[0].glyphs[5].glyphCode).toBe('B313');
    });

    it('reads a text between // as a word of its own', () => {
      const groups = groupsOf('B313//!New York!//B291');

      // note: `//` writes a space, which is a word of its own between the three
      expect(groups).toHaveLength(5);
      expect(groups[2].glyphs.map((glyph) => glyph.parts[0].text)).toEqual(['N', 'e', 'w', ' ', 'Y', 'o', 'r', 'k']);
    });

    it('gives no warning', () => {
      expect(warningsOf('B513/!Karl!')).toEqual([]);
    });
  });

  describe('when the text character carries what any character can', () => {
    it('keeps a character option bracket on the text character', () => {
      expect(firstCharacterOf('[color=red]!Karl!').options).toEqual({ color: 'red' });
    });

    // note: a position after a text moves the block: its x is the blank before
    // the first letter, its y lowers every letter
    it.each([
      ['!Karl!:2,0', { x: 2, y: 0 }, { y: 0 }],
      ['!Karl!:2', { x: 2 }, {}],
      ['!Karl!:,3', { y: 3 }, { y: 3 }],
    ])('reads the position of %s as the x of the first letter and the y of every letter', (input, first, later) => {
      expect(partsOf(input)).toEqual([
        [textPart('K', first)], [textPart('a', later)], [textPart('r', later)], [textPart('l', later)],
      ]);
    });

    it('marks the last letter of the text as the head of its word', () => {
      const heads = groupsOf('!Karl!^/B313')[0].glyphs.map((glyph) => glyph.isHeadGlyph === true);

      expect(heads).toEqual([false, false, false, true, false]);
    });

    it('refuses a text of several letters where a part follows it, as a word in a part', () => {
      const parts = firstCharacterOf('!Karl!;B81').parts;

      expect(parts[0]).toEqual(textPart('Karl', {
        error: 'Multi-character text "Karl" is a word and cannot be composed with ;',
        errorCode: 'WORD_AS_PART',
        errorSource: '!Karl!',
      }));
      expect(parts[1].codeName).toBe('B81');
    });
  });

  describe('when a text stands in a part', () => {
    it('refuses a text of several letters in a later part as a word, and keeps the part before it', () => {
      const groups = groupsOf('B291;!Karl!');

      expect(groups).toHaveLength(1);
      expect(groups[0].glyphs).toHaveLength(1);
      expect(groups[0].glyphs[0].parts.map((part) => part.errorCode ?? part.codeName)).toEqual(['B291', 'WORD_AS_PART']);
      expect(groups[0].glyphs[0].parts[1].errorSource).toBe('!Karl!');
      expect(warningsOf('B291;!Karl!')).toEqual([]);
    });

    it('reads a text behind a part bracket, the bracket on the one part of every letter', () => {
      const red = { options: { color: 'red' } };

      expect(partsOf('[color=red]>!Karl!'))
        .toEqual([[textPart('K', red)], [textPart('a', red)], [textPart('r', red)], [textPart('l', red)]]);
    });
  });

  describe('when the position after a text cannot be read', () => {
    it.each(['!Karl!:abc', '!a b!:1,2,3'])('reports %s as a malformed position, quoted as written', (input) => {
      expect(firstCharacterOf(input).parts).toEqual([
        { error: `Invalid format: ${input}`, errorSource: input, errorCode: 'MALFORMED_COORDINATES' },
      ]);
    });
  });

  describe('when the text holds a line break', () => {
    it('keeps the line break in the text, as the letter it is', () => {
      expect(partsOf('!a\nb!')).toEqual([[textPart('a')], [textPart('\n')], [textPart('b')]]);
    });

    it.each(['!a\nb!', '!a\nb\r\nc!'])('reports the build once for the text, however many breaks it holds', (input) => {
      const builder = new BlissSVGBuilder(input);

      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNSUPPORTED_LINE_BREAK', input]]);
    });

    it.each(LINE_BREAKS)('reports %s as a line break and keeps it', (_label, codePoint) => {
      const input = `!a${String.fromCharCode(codePoint)}b!`;
      const builder = new BlissSVGBuilder(input);

      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNSUPPORTED_LINE_BREAK', input]]);
      expect(builder.toString()).toBe(input);
    });

    it.each(BLANKS_ON_ONE_LINE)('reports nothing for %s', (_label, codePoint) => {
      expect(new BlissSVGBuilder(`!a${String.fromCharCode(codePoint)}b!`).warnings).toEqual([]);
    });
  });

  describe('when a ! opens no text', () => {
    // pins the parse of these three as it was before texts were read
    it.each([
      ['!Karl', ['Invalid format: !Karl']],
      ['!!', ['Invalid format: !!']],
      ['B313^!x!', ['Invalid format: B313^!x!']],
    ])('reads %s as the code it is', (input, read) => {
      const groups = groupsOf(input);

      expect(groups).toHaveLength(1);
      expect(groups[0].glyphs).toHaveLength(1);
      expect(groups[0].glyphs[0].parts.map((part) => part.error ?? part.codeName)).toEqual(read);
      expect(warningsOf(input)).toEqual([]);
    });
  });

  describe('when a warning quotes a word that holds a text', () => {
    it('quotes the text as written', () => {
      expect(warningsOf('!a b!^/B313^')).toEqual([{
        code: 'MULTIPLE_HEAD_MARKERS',
        message: 'Multiple head markers (^) found in word: !a b!^/B313^. Using first marked glyph.',
        source: '!a b!^/B313^',
      }]);
    });
  });

  describe('when the input writes the reserved marks itself', () => {
    it('reads them as the replacement character, never as a text', () => {
      const parts = partsOf('B313/\uFDD00\uFDD1/!Karl!');

      expect(parts[1]).toEqual([{ error: 'Invalid format: \uFFFD0\uFFFD', errorSource: '\uFFFD0\uFFFD' }]);
      expect(parts.slice(2)).toEqual([[textPart('K')], [textPart('a')], [textPart('r')], [textPart('l')]]);
    });
  });

  describe("when a definition's code string holds a text", () => {
    const definitions = {
      TEXTWORD: { codeString: 'B513/!a;b!' },
      TEXTNAME: { codeString: '!Karl!' },
      TEXTSTYLED: { codeString: '!Karl!;B81', defaultOptions: { color: 'red' } },
      TEXTCHAIN: { codeString: 'TEXTNAME' },
      PLAINNAME: { codeString: 'B313' },
      TEXTGLYPH: { type: 'glyph', codeString: '!Karl!' },
      TEXTMARKED: { codeString: 'B313/' + String.fromCharCode(0xFDD0) + '0' + String.fromCharCode(0xFDD1) },
      TEXTSTANDIN: { codeString: String.fromCharCode(0xFDD0) },
      BRACKETWORD: { codeString: '[color=red]B313/B291' },
      BRACKETPARTS: { codeString: 'B291;[color=red;stroke-width=1]>B81' },
    };
    beforeAll(() => { BlissSVGBuilder.define(definitions); });
    afterAll(() => Object.keys(definitions).forEach((name) => BlissSVGBuilder.removeDefinition(name)));

    it('reads the name as the characters its code string writes, a letter of the text in each', () => {
      const groups = groupsOf('TEXTWORD');

      expect(groups).toHaveLength(1);
      expect(groups[0].glyphs).toHaveLength(4);
      expect(groups[0].glyphs.slice(1)).toEqual([letter('a'), letter(';'), letter('b')]);
      expect(warningsOf('TEXTWORD')).toEqual([]);
    });

    it('reads each use of the name as the word written out', () => {
      expect(groupsOf('TEXTWORD//TEXTWORD')).toEqual(groupsOf('B513/!a;b!//B513/!a;b!'));
    });

    it('drops a part written on the name, names it and keeps the word', () => {
      expect(groupsOf('TEXTWORD;B81')).toEqual(groupsOf('TEXTWORD'));
      expect(warningsOf('TEXTWORD;B81').map((w) => [w.code, w.source]))
        .toEqual([['MISPLACED_CHARACTER_INDICATOR', 'TEXTWORD']]);
    });

    it('keeps the texts of the input and of the definition apart', () => {
      // pins the one counter of a parse: a definition's text never takes the number of an input's
      const texts = groupsOf('!x!/TEXTWORD/!y!/TEXTNAME')[0].glyphs.map((glyph) => glyph.parts[0].text);

      expect(texts).toEqual(['x', undefined, 'a', ';', 'b', 'y', 'K', 'a', 'r', 'l']);
    });

    it('reads a name that is one text as the letters of that text', () => {
      expect(groupsOf('TEXTNAME')[0].glyphs).toEqual([letter('K'), letter('a'), letter('r'), letter('l')]);
    });

    it('reads a position written on the name onto its first letter, as on any name of a word', () => {
      expect(partsOf('TEXTNAME:2,0'))
        .toEqual([[textPart('K', { x: 2, y: 0 })], [textPart('a')], [textPart('r')], [textPart('l')]]);
    });

    it('drops a character bracket written on the name, which stands for a word, and names it', () => {
      expect(groupsOf('[color=red]TEXTNAME')[0].glyphs.map((glyph) => glyph.options))
        .toEqual([undefined, undefined, undefined, undefined]);
      expect(warningsOf('[color=red]TEXTNAME').map((w) => [w.code, w.source]))
        .toEqual([['MISPLACED_CHARACTER_OPTION', 'TEXTNAME']]);
    });

    it("gives the definition's own options to the parts it draws, the text among them, as any name does", () => {
      // note: a definition's own options are its parts', never its character's, so a part added beside them keeps its own
      const character = firstCharacterOf('TEXTSTYLED');

      expect(character.options).toBeUndefined();
      expect(character.parts.map((part) => part.options)).toEqual([{ color: 'red' }, { color: 'red' }]);
    });

    it('keeps a character bracket where the name is used on the character, over the parts the definition styles', () => {
      expect(firstCharacterOf('[color=blue]TEXTSTYLED').options).toEqual({ color: 'blue' });
    });

    it('reads a position written on a name of that name onto its first letter', () => {
      expect(partsOf('TEXTCHAIN:,3')).toEqual([[textPart('K', { y: 3 })], [textPart('a')], [textPart('r')], [textPart('l')]]);
    });

    it('reads a position on a name that stands for no text as a part slot does', () => {
      // pins that only a name of a text character is expanded with its position
      expect(firstCharacterOf('PLAINNAME:2,0')).toEqual({
        parts: [{ codeName: 'B313', x: 2, y: 0, _aliasCodeName: 'PLAINNAME', parts: [{ codeName: 'H', x: 0, y: 8 }] }],
      });
    });

    // note: a typed glyph is one character and a text of several letters is a word, so
    // define() refuses TEXTGLYPH and the name stands for nothing
    it('reads the name of a typed glyph whose code string is a text of several letters as an unknown code', () => {
      const builder = new BlissSVGBuilder('TEXTGLYPH');

      expect(BlissSVGBuilder.isDefined('TEXTGLYPH')).toBe(false);
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'TEXTGLYPH']]);
    });

    it('reads that name as an unknown code where a position is written on it', () => {
      const builder = new BlissSVGBuilder('TEXTGLYPH:2,0');

      expect(builder.toJSON().groups[0].glyphs).toEqual([{ parts: [{ codeName: 'TEXTGLYPH', x: 2, y: 0 }] }]);
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'TEXTGLYPH']]);
    });

    it('reads a part bracket of several options in a code string that holds no text and no block', () => {
      // regression: only a code string holding a text or a block was set aside whole; this one
      // was split at the ";" in its bracket, and each half was reported as an unknown code
      const builder = new BlissSVGBuilder('BRACKETPARTS');

      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].glyphs[0].parts[1].options).toEqual({ color: 'red', strokeWidth: '1' });
      expect(builder.toString()).toBe('B291;[color=red;stroke-width=1]>B81');
    });

    it('reads the reserved marks in a code string as the replacement character, never as a text of the input', () => {
      const parts = groupsOf('!x!/TEXTMARKED')[0].glyphs.map((glyph) => glyph.parts);

      expect(parts[0]).toEqual([textPart('x')]);
      expect(parts[2]).toEqual([{ error: 'Invalid format: \uFFFD0\uFFFD', errorSource: '\uFFFD0\uFFFD' }]);
    });

    // regression: a code string that is the stand-in for a text, with no text mark
    // in it, passed for a text, and the reader threw asking for its letters
    it('reads a code string that is one reserved mark as an unknown code, behind a part bracket and in a composition object', () => {
      const replaced = String.fromCharCode(0xFFFD);
      const behindBracket = new BlissSVGBuilder('[color=red]>TEXTSTANDIN/B313');
      const inObject = new BlissSVGBuilder({ groups: [{ glyphs: [{ glyphCode: 'TEXTSTANDIN', parts: [{ codeName: 'TEXTSTANDIN' }] }] }] });

      expect(behindBracket.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', replaced]]);
      expect(behindBracket.toString()).toBe(`[color=red]>${replaced}/B313`);
      expect(inObject.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', replaced]]);
      expect(inObject.toString()).toBe(replaced);
    });

    it('reads a code string that holds neither a text nor a block as it did before texts were read', () => {
      expect(groupsOf('BRACKETWORD')).toEqual(groupsOf('[color=red]B313/B291'));
      expect(groupsOf('BRACKETWORD')[0].glyphs.map((glyph) => glyph.options)).toEqual([{ color: 'red' }, undefined]);
      expect(warningsOf('BRACKETWORD')).toEqual([]);
    });
  });

  describe('when the exported readers meet a text or a caption block', () => {
    it('finds no option separator inside a text or a block', () => {
      expect(writesOptionSeparator('!a|b!')).toBe(false);
      expect(writesOptionSeparator('B313{a|b}')).toBe(false);
      expect(writesOptionSeparator('[color=red]|!a|b!')).toBe(true);
    });

    it('finds no word indicator list inside a text or a block', () => {
      expect(writesWordIndicatorList('!a;;b!')).toBe(false);
      expect(writesWordIndicatorList('B313{a;;b}')).toBe(false);
      expect(writesWordIndicatorList('!a!;;B86')).toBe(true);
    });

    it('finds a word indicator list written with whitespace between its marks', () => {
      expect(writesWordIndicatorList('B313; ;B86')).toBe(true);
    });

    it('drops whitespace around a text, a bracket and a block and keeps it inside them', () => {
      expect(withoutInputWhitespace('!a b! / [c=1 2]B313 {c d} ')).toBe('!a b!/[c=1 2]B313{c d}');
    });
  });
});
