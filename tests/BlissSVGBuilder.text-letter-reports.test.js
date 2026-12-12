import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins that what is reported about an inline text is reported once for the
 * text, quoting it as written, although the text is one character for each
 * of its letters.
 *
 * Covers:
 * - A line break in a text: one `UNSUPPORTED_LINE_BREAK` for the text however
 *   many breaks it holds, one for letters written apart, one for each text of
 *   a word, and one of its own for a letter in a later part.
 * - A caption block after a text that is not the last character of its word:
 *   one `MISPLACED_CAPTION`.
 * - A position after a text that no number can hold, and one in a part
 *   bracket before it that cannot be read: one `MALFORMED_COORDINATES`.
 *
 * Does NOT cover:
 * - The tree a text makes and the other reports quoted from it (a position
 *   that cannot be read, a word in a part), see
 *   `BlissSVGBuilder.text-letters.test.js`.
 * - Every kind of line break a text can hold, see
 *   `BlissParser.inline-text.test.js`.
 * - Letters with no built-in shape, see
 *   `BlissSVGBuilder.text-fallback-warnings.test.js`.
 */

const build = (input) => new BlissSVGBuilder(input);
const reportsOf = (input) => build(input).warnings.map(({ code, source }) => [code, source]);
const firstPartsOf = (input) => build(input).toJSON().groups[0].glyphs.map((glyph) => glyph.parts[0]);

describe('BlissSVGBuilder text letter reports', () => {
  describe('when a text holds a line break', () => {
    it('reports it once for the text, quoting the text as written', () => {
      expect(reportsOf('!a\nb!')).toEqual([['UNSUPPORTED_LINE_BREAK', '!a\nb!']]);
    });

    it('reports two line breaks in one text once', () => {
      expect(reportsOf('!a\n\nb!')).toEqual([['UNSUPPORTED_LINE_BREAK', '!a\n\nb!']]);
    });

    it('reports letters written apart as the one text they are', () => {
      expect(reportsOf('!a!/!\n!/!b!')).toEqual([['UNSUPPORTED_LINE_BREAK', '!a\nb!']]);
    });

    it('reports each text of a word that a Bliss character parts, each by its own letters', () => {
      expect(reportsOf('!a\nb!/B313/!c\nd!')).toEqual([
        ['UNSUPPORTED_LINE_BREAK', '!a\nb!'],
        ['UNSUPPORTED_LINE_BREAK', '!c\nd!'],
      ]);
    });

    it('reports a line break letter in a later part by itself', () => {
      expect(reportsOf('H;!\n!')).toEqual([['UNSUPPORTED_LINE_BREAK', '!\n!']]);
    });

    it('reports nothing for a text without one', () => {
      expect(reportsOf('!a b!')).toEqual([]);
    });

    it('reports texts a font draws as the one text they are too, joined to the letters beside them', () => {
      // note: a letter with no built-in shape is a letter of its run as any other is
      const breaks = build('!λ\n!/!λμ!').warnings.filter((warning) => warning.code === 'UNSUPPORTED_LINE_BREAK');

      expect(breaks.map((warning) => warning.source)).toEqual(['!λ\nλμ!']);
    });
  });

  describe('when a caption block follows a text that does not end its word', () => {
    it('reports the caption once, though the bracket before the text is read for every letter', () => {
      expect(reportsOf('[color=red]!ab!{hi}/B313')).toEqual([['MISPLACED_CAPTION', 'caption=hi']]);
    });

    it('keeps the caption on the first letter alone and the colour on every letter', () => {
      const glyphs = build('[color=red]!ab!{hi}/B313').toJSON().groups[0].glyphs;

      expect(glyphs.slice(0, 2).map((glyph) => glyph.options)).toEqual([
        { color: 'red', caption: 'hi' }, { color: 'red' },
      ]);
    });
  });

  describe('when a part bracket before a text holds a position that cannot be read', () => {
    it('reports it once, though every letter reads its copy of the bracket', () => {
      expect(reportsOf('[y=abc]>!ab!')).toEqual([['MALFORMED_COORDINATES', 'y=abc']]);
    });
  });

  describe('when a position after a text is too large for a number', () => {
    it('reports it once and moves no letter', () => {
      expect(reportsOf('!ab!:,1e400')).toEqual([['MALFORMED_COORDINATES', 'y=1e400']]);
      expect(firstPartsOf('!ab!:,1e400')).toEqual([{ text: 'a' }, { text: 'b' }]);
    });
  });
});
