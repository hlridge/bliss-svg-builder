import { describe, it, expect } from 'vitest';
import { BlissParser } from '../src/lib/bliss-parser.js';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins what the parser makes of a `{...}` block while captions are stored and
 * saved but not drawn: the block is the caption of its word, kept in the
 * word's options under `caption`, and EVERY input holding a `{` warns
 * `UNSUPPORTED_TEXT_BLOCKS` (a caption that silently did not draw would
 * violate visible-not-silent). The warning is counted AFTER tokenization, so a
 * literal `{` inside a quoted option value never counts and a block counts
 * once regardless of the braces in its content.
 *
 * Covers:
 * - A trailing `{text}`: the word's `caption`, its characters preserved, and
 *   the UNSUPPORTED_TEXT_BLOCKS warning (the visibility witness).
 * - The builder surface: the warning surfaces on `builder.warnings`, the base
 *   still renders, `toString()` keeps the caption.
 * - Verbatim content including whitespace, punctuation, empty `{}`, nested
 *   braces and placeholder-ID-shaped content.
 * - A `{` inside a quoted option value never triggers the warning.
 * - A block on an earlier character of a word, and several blocks in one
 *   input: each is read where it stands.
 *
 * Does NOT cover:
 * - Where a block opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - Every place a block can stand and what each gives, see
 *   `BlissParser.captions.test.js`.
 * - Drawing a caption (not shipped yet).
 */
describe('BlissParser text-label placeholder pre-pass', () => {
  const textWarnings = (r) =>
    (r._parseWarnings ?? []).filter((w) => w.code === 'UNSUPPORTED_TEXT_BLOCKS');

  describe('when the input has a single trailing {text} block', () => {
    it('captures the text as the word\'s caption, preserves all glyphs, and warns UNSUPPORTED_TEXT_BLOCKS', () => {
      const r = BlissParser.parse('H/B313{a}');
      expect(r.groups[0].glyphs).toHaveLength(2);
      expect(r.groups[0].options).toEqual({ caption: 'a' });
      expect(r.groups[0].text).toBeUndefined();
      // regression (Phase 2.2): a single block used to parse with zero
      // warnings while rendering and toString() dropped it silently
      expect(textWarnings(r)).toHaveLength(1);
      // the source names the ORIGINAL input, not the tokenized form
      expect(textWarnings(r)[0].source).toBe('H/B313{a}');
    });

    it('preserves arbitrary content verbatim including spaces and punctuation', () => {
      const r = BlissParser.parse('B313{hello world!}');
      expect(r.groups[0].options.caption).toBe('hello world!');
      expect(textWarnings(r)).toHaveLength(1);
    });

    it('captures empty content as the empty string', () => {
      const r = BlissParser.parse('B313{}');
      expect(r.groups[0].options.caption).toBe('');
      expect(textWarnings(r)).toHaveLength(1);
    });

    it('accepts placeholder-ID-shaped content without colliding with internal markers', () => {
      // A user writing `{PLACEHOLDER_0}` literally must round-trip.
      const r = BlissParser.parse('B313{PLACEHOLDER_0}');
      expect(r.groups[0].options.caption).toBe('PLACEHOLDER_0');
    });

    it('preserves `[PLACEHOLDER_0]`-shaped text content alongside a real bracket-option block', () => {
      // The real `[color=red]` becomes an internal PLACEHOLDER_0 token when
      // the regions are set aside; the `{[PLACEHOLDER_0]}` content is kept
      // verbatim and must not be re-replaced.
      const r = BlissParser.parse('[color=red]||B313{[PLACEHOLDER_0]}');
      expect(r.options).toEqual({ color: 'red' });
      expect(r.groups[0].options.caption).toBe('[PLACEHOLDER_0]');
    });
  });

  describe('when the block is observed on the builder surface', () => {
    it('warns, renders the base, and keeps the caption in toString()', () => {
      const b = new BlissSVGBuilder('B291{hej}');
      expect(b.warnings.map((w) => w.code)).toContain('UNSUPPORTED_TEXT_BLOCKS');
      expect(b.svgCode).toContain('<path');
      expect(b.toString()).toBe('[caption=hej]|B291');
    });
  });

  describe('when {text} content contains brackets, braces, or other delimiters', () => {
    it.each([
      ['square brackets', 'H//C8{hello [world]}', 'hello [world]'],
      ['curly brackets', 'H//C8{hello {world}}', 'hello {world}'],
      ['mixed brackets', 'H//C8{hello [world] and {stuff}}', 'hello [world] and {stuff}'],
      ['delimiters', 'H//C8{text with []{}():;,/}', 'text with []{}():;,/']
    ])('preserves %s verbatim in {text} content', (description, input, expectedText) => {
      const result = BlissParser.parse(input);

      // With implicit space groups interleaved as [H, TSP, C8], C8 is at index 2.
      expect(result.groups[2].options.caption).toBe(expectedText);
      expect(textWarnings(result)).toHaveLength(1);
    });
  });

  describe('when the {text} content contains nested braces', () => {
    it('counts the block once and preserves the nested characters', () => {
      const r = BlissParser.parse('B313{hello {world} and [stuff]}');
      expect(r.groups[0].options.caption).toBe('hello {world} and [stuff]');
      // note: a `}` closes a block only before `/`, another block or the end
      // of the input, so the inner braces are content and the whole span is
      // ONE block
      expect(textWarnings(r)).toHaveLength(1);
    });
  });

  describe('when a literal { sits inside a quoted option value', () => {
    // regression (Phase 2.2): the pre-move check counted raw `{` characters
    // BEFORE tokenization, so two quoted braces spuriously warned
    it.each([
      ['one quoted brace', '[data-t="a{b"]||B291'],
      ['two quoted braces', '[data-t="a{b{c"]||B291']
    ])('does not warn for %s', (description, input) => {
      const r = BlissParser.parse(input);
      expect(textWarnings(r)).toHaveLength(0);
    });
  });

  describe('when a single block sits mid-string instead of trailing', () => {
    it('warns and keeps the block on the character it is written on', () => {
      // the block ends a character that does not end the word, so it stays
      // with that character, where the build reports it as misplaced
      const r = BlissParser.parse('B291{hej}/B313');
      expect(textWarnings(r)).toHaveLength(1);
      expect(r.groups[0].glyphs.map((glyph) => glyph.options)).toEqual([{ caption: 'hej' }, undefined]);
      expect(r.groups[0].options).toBeUndefined();
    });
  });

  describe('when the input has multiple {...} blocks', () => {
    it('emits one UNSUPPORTED_TEXT_BLOCKS warning and gives each word its own caption when blocks live in different groups', () => {
      const r = BlissParser.parse('B313{first}//B431{second}');
      expect(textWarnings(r)).toHaveLength(1);
      expect(r.groups.map((group) => group.options?.caption)).toEqual(['first', undefined, 'second']);
    });

    it('emits a UNSUPPORTED_TEXT_BLOCKS warning when multiple blocks live in the same group', () => {
      const r = BlissParser.parse('H/B313{a}/B313{b}');
      const [warning] = textWarnings(r);
      expect(warning).toBeDefined();
      expect(warning.message).toMatch(/not supported/i);
      // the block that ends the word is its caption; the earlier one stays on
      // its character
      expect(r.groups[0].options).toEqual({ caption: 'b' });
      expect(r.groups[0].glyphs.map((glyph) => glyph.options)).toEqual([undefined, { caption: 'a' }, undefined]);
    });

    it('keeps the first of two blocks that sit adjacent on one character and names the second', () => {
      const r = BlissParser.parse('B313{a}{b}');
      expect(r.groups[0].options).toEqual({ caption: 'a' });
      expect(r._parseWarnings.filter((w) => w.code === 'MULTIPLE_CAPTIONS').map((w) => w.source)).toEqual(['{b}']);
    });
  });
});
