import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  BlissParser, writesOptionSeparator, writesWordIndicatorList, withoutInputWhitespace,
} from '../src/lib/bliss-parser.js';
import { TEXT_PART_CODE } from '../src/lib/bliss-constants.js';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins what the parser makes of an inline text, `!...!` written where a
 * character starts: one character whose first part holds the text as written
 * under the library's own code name for a text.
 *
 * Covers:
 * - The parse result of a text character, alone, beside other characters and
 *   as a word of its own.
 * - Options, a position, a head marker and a further part on a text character.
 * - A position after a text that cannot be read.
 * - A line break inside a text: kept, and reported once by the build, for
 *   each of the seven characters that end a line and for no other blank.
 * - A `!` that opens no text: the parse result is what it was before texts
 *   were read.
 * - Warnings that quote a word holding a text, and input that writes the
 *   library's reserved marks itself.
 * - The three exported readers of a code string on input that holds a text.
 * - A text in a definition's code string: read where the definition stands
 *   for a character or a word, left unread in a typed glyph.
 *
 * Does NOT cover:
 * - Where a text opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - Saves, JSON, snapshots and handles of a text character, see
 *   `BlissSVGBuilder.inline-text-storage.test.js`.
 * - What `define()` accepts and refuses in a code string that holds a text,
 *   see `BlissSVGBuilder.definition-regions.test.js`.
 * - Drawing a text (not shipped yet).
 */
describe('BlissParser inline text', () => {
  const groupsOf = (input) => BlissParser.fromString(input).groups;
  const firstCharacterOf = (input) => groupsOf(input)[0].glyphs[0];
  const warningsOf = (input) => BlissParser.fromString(input)._parseWarnings ?? [];
  const textPart = (text, rest = {}) => ({ codeName: TEXT_PART_CODE, text, ...rest });
  // Given as code points, so that none of them stands in this file unseen.
  const LINE_BREAKS = [
    ['a line feed', 0x0A], ['a vertical tab', 0x0B], ['a form feed', 0x0C], ['a carriage return', 0x0D],
    ['a next-line mark', 0x85], ['a line separator', 0x2028], ['a paragraph separator', 0x2029],
  ];
  const BLANKS_ON_ONE_LINE = [['a tab', 0x09], ['a space', 0x20], ['a no-break space', 0xA0]];

  describe('when a text stands where a character starts', () => {
    it('reads B513/!Karl! as one word of two characters, the second holding the text', () => {
      const groups = groupsOf('B513/!Karl!');

      expect(groups).toHaveLength(1);
      expect(groups[0].glyphs).toHaveLength(2);
      expect(groups[0].glyphs[1]).toEqual({ parts: [textPart('Karl')], isExternalGlyph: true });
    });

    it('keeps the whitespace written inside the text and drops it around the text', () => {
      const groups = groupsOf(' ! a b ! / B313 ');

      expect(groups[0].glyphs[0].parts).toEqual([textPart(' a b ')]);
      expect(groups[0].glyphs[1].glyphCode).toBe('B313');
    });

    it('reads a text between // as a word of its own', () => {
      const groups = groupsOf('B313//!New York!//B291');

      // note: `//` writes a space, which is a word of its own between the three
      expect(groups).toHaveLength(5);
      expect(groups[2].glyphs).toEqual([{ parts: [textPart('New York')], isExternalGlyph: true }]);
    });

    it('gives no warning', () => {
      expect(warningsOf('B513/!Karl!')).toEqual([]);
    });
  });

  describe('when the text character carries what any character can', () => {
    it('keeps a character option bracket on the text character', () => {
      expect(firstCharacterOf('[color=red]!Karl!').options).toEqual({ color: 'red' });
    });

    it.each([
      ['!Karl!:2,0', { x: 2, y: 0 }],
      ['!Karl!:2', { x: 2 }],
      ['!Karl!:,3', { y: 3 }],
    ])('reads the position of %s onto the text part', (input, position) => {
      expect(firstCharacterOf(input).parts).toEqual([textPart('Karl', position)]);
    });

    it('marks the text character as the head of its word', () => {
      expect(firstCharacterOf('!Karl!^/B313').isHeadGlyph).toBe(true);
    });

    it('reads a further part after the text', () => {
      const parts = firstCharacterOf('!Karl!;B81').parts;

      expect(parts[0]).toEqual(textPart('Karl'));
      expect(parts[1].codeName).toBe('B81');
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
    it('keeps the line break in the text', () => {
      expect(firstCharacterOf('!a\nb!').parts).toEqual([textPart('a\nb')]);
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
    // pins the parse of these four as it was before texts were read
    it.each([
      ['!Karl', ['Invalid format: !Karl']],
      ['!!', ['Invalid format: !!']],
      ['B291;!Karl!', ['B291', 'Invalid format: !Karl!']],
      ['B313^!x!', ['Invalid format: B313^!x!']],
    ])('reads %s as the code it is', (input, read) => {
      const groups = groupsOf(input);

      expect(groups).toHaveLength(1);
      expect(groups[0].glyphs).toHaveLength(1);
      expect(groups[0].glyphs[0].parts.map((part) => part.error ?? part.codeName)).toEqual(read);
      expect(warningsOf(input)).toEqual([]);
    });

    it('reads no text behind a part bracket', () => {
      expect(firstCharacterOf('[color=red]>!Karl!').parts)
        .toEqual([{ options: { color: 'red' }, error: 'Invalid format: !Karl!', errorSource: '!Karl!' }]);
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
      const parts = groupsOf('B313/\uFDD00\uFDD1/!Karl!')[0].glyphs.map((glyph) => glyph.parts);

      expect(parts[1]).toEqual([{ error: 'Invalid format: \uFFFD0\uFFFD', errorSource: '\uFFFD0\uFFFD' }]);
      expect(parts[2]).toEqual([textPart('Karl')]);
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
      BRACKETWORD: { codeString: '[color=red]B313/B291' },
      BRACKETPARTS: { codeString: 'B291;[color=red;stroke-width=1]>B81' },
    };
    beforeAll(() => { BlissSVGBuilder.define(definitions); });
    afterAll(() => Object.keys(definitions).forEach((name) => BlissSVGBuilder.removeDefinition(name)));

    it('reads the name as the characters its code string writes, the text whole', () => {
      const groups = groupsOf('TEXTWORD');

      expect(groups).toHaveLength(1);
      expect(groups[0].glyphs).toHaveLength(2);
      expect(groups[0].glyphs[1]).toEqual({ parts: [textPart('a;b')], isExternalGlyph: true });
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

      expect(texts).toEqual(['x', undefined, 'a;b', 'y', 'Karl']);
    });

    it('reads a name that is one text as that text character', () => {
      expect(firstCharacterOf('TEXTNAME')).toEqual({ parts: [textPart('Karl')], isExternalGlyph: true });
    });

    it('reads a position written on the name onto the text', () => {
      expect(firstCharacterOf('TEXTNAME:2,0').parts).toEqual([textPart('Karl', { x: 2, y: 0 })]);
    });

    it('keeps a character bracket written on the name on the text character', () => {
      expect(firstCharacterOf('[color=red]TEXTNAME').options).toEqual({ color: 'red' });
    });

    it("gives the definition's own options to the text character, not to its parts", () => {
      // note: a text is a character, so nothing can be written on it as on a part
      const character = firstCharacterOf('TEXTSTYLED');

      expect(character.options).toEqual({ color: 'red' });
      expect(character.parts.map((part) => part.options)).toEqual([undefined, undefined]);
    });

    it('lets a character bracket where the name is used win over the options of the definition', () => {
      expect(firstCharacterOf('[color=blue]TEXTSTYLED').options).toEqual({ color: 'blue' });
    });

    it('reads a position written on a name of that name onto the text', () => {
      expect(firstCharacterOf('TEXTCHAIN:,3').parts).toEqual([textPart('Karl', { y: 3 })]);
    });

    it('reads a position on a name that stands for no text as a part slot does', () => {
      // pins that only a name of a text character is expanded with its position
      expect(firstCharacterOf('PLAINNAME:2,0')).toEqual({
        parts: [{ codeName: 'B313', x: 2, y: 0, _aliasCodeName: 'PLAINNAME', parts: [{ codeName: 'H', x: 0, y: 8 }] }],
      });
    });

    it('reads no text in a typed glyph', () => {
      const builder = new BlissSVGBuilder('TEXTGLYPH');

      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', '!Karl!']]);
    });

    it('reads no text in a typed glyph where a position is written on its name', () => {
      // pins that only a bare alias of a text character is expanded with its position
      const builder = new BlissSVGBuilder('TEXTGLYPH:2,0');

      expect(builder.toJSON().groups[0].glyphs).toEqual([{ parts: [{ codeName: '!Karl!', x: 2, y: 0 }] }]);
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', '!Karl!']]);
    });

    it('sets nothing aside in a code string that holds no text and no block', () => {
      // note: pins the reading of today, a known defect: a part bracket of several options in a
      // code string is split at its ";". A code string holding a text or a block is set aside
      // whole and reads the bracket; this one is read as before until that defect is fixed.
      const builder = new BlissSVGBuilder('BRACKETPARTS');

      expect(builder.warnings.map((w) => [w.code, w.source]))
        .toEqual([['UNKNOWN_CODE', '[color=red'], ['UNKNOWN_CODE', 'stroke-width=1]>B81']]);
    });

    it('reads the reserved marks in a code string as the replacement character, never as a text of the input', () => {
      const parts = groupsOf('!x!/TEXTMARKED')[0].glyphs.map((glyph) => glyph.parts);

      expect(parts[0]).toEqual([textPart('x')]);
      expect(parts[2]).toEqual([{ error: 'Invalid format: \uFFFD0\uFFFD', errorSource: '\uFFFD0\uFFFD' }]);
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
