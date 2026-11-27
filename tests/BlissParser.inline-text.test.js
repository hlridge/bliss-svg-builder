import { describe, it, expect } from 'vitest';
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
 * - A line break inside a text: kept, and reported once by the build.
 * - A `!` that opens no text: the parse result is what it was before texts
 *   were read.
 * - Warnings that quote a word holding a text, and input that writes the
 *   library's reserved marks itself.
 * - The three exported readers of a code string on input that holds a text.
 *
 * Does NOT cover:
 * - Where a text opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - Saves, JSON, snapshots and handles of a text character, see
 *   `BlissSVGBuilder.inline-text-storage.test.js`.
 * - A text inside a definition's code string (not read yet).
 * - Drawing a text (not shipped yet).
 */
describe('BlissParser inline text', () => {
  const groupsOf = (input) => BlissParser.fromString(input).groups;
  const firstCharacterOf = (input) => groupsOf(input)[0].glyphs[0];
  const warningsOf = (input) => BlissParser.fromString(input)._parseWarnings ?? [];
  const textPart = (text, rest = {}) => ({ codeName: TEXT_PART_CODE, text, ...rest });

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
