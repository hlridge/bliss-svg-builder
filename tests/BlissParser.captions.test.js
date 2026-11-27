import { describe, it, expect } from 'vitest';
import { BlissParser } from '../src/lib/bliss-parser.js';
import { TEXT_PART_CODE } from '../src/lib/bliss-constants.js';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins where the parser puts a caption block, `{...}`: a block that ends its
 * word is the word's option `caption`, the same as `[caption=...]|` writes.
 *
 * Covers:
 * - A block that ends its word, also behind a word indicator list and with a
 *   head marker in the word.
 * - Several captions for one place: an option beats a block, the first block
 *   beats a later one, each loser is named.
 * - A block on a character that does not end its word, and a caption written
 *   on a part: kept where written, reported by the build.
 * - A block where a character belongs and none is written: dropped and named.
 * - A block in a word that holds no character: kept on that empty word,
 *   reported by the build.
 * - A `}` that closes no block, a block on a space, and a line break in a
 *   caption.
 *
 * Does NOT cover:
 * - Where a block opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - The UNSUPPORTED_TEXT_BLOCKS warning every block input still gives, see
 *   `BlissParser.text-labels.test.js`.
 * - The value rules and the saves of the `caption` option, see
 *   `BlissSVGBuilder.caption-storage.test.js`; a bare `[caption]`, see
 *   `BlissSVGBuilder.bare-text-option.test.js`.
 * - A block inside a definition's code string (not read yet).
 * - Drawing a caption (not shipped yet).
 */
describe('BlissParser captions', () => {
  const groupsOf = (input) => BlissParser.fromString(input).groups;
  const warningsOf = (input, code) =>
    (BlissParser.fromString(input)._parseWarnings ?? []).filter((w) => w.code === code);
  const sourcesOf = (input, code) => warningsOf(input, code).map((w) => w.source);
  const reportsOf = (input) => new BlissSVGBuilder(input).warnings.map((w) => [w.code, w.source]);

  describe('when a block ends its word', () => {
    it('stores the block as the caption option of the word', () => {
      expect(groupsOf('B464{name}')[0].options).toEqual({ caption: 'name' });
    });

    it('gives the same word as the caption written as an option', () => {
      expect(groupsOf('B464{name}')).toEqual(groupsOf('[caption=name]|B464'));
    });

    it('stores an empty block as an empty caption', () => {
      expect(groupsOf('B313{}')[0].options).toEqual({ caption: '' });
    });

    it('stores the caption of a word that is an inline text', () => {
      const [word] = groupsOf('!Karl!{name}');

      expect(word.options).toEqual({ caption: 'name' });
      expect(word.glyphs[0].parts).toEqual([{ codeName: TEXT_PART_CODE, text: 'Karl' }]);
    });

    it.each([
      ['B313;;B86{hi}', ['B86'], 1],
      ['B313/B291;;B86{hi}', ['B86'], 2],
      ['B937^/B291;;B81{hi}', ['B81'], 2],
    ])('reads %s as the caption of the word, its word indicators intact', (input, indicators, characters) => {
      const [word] = groupsOf(input);

      expect(word.options).toEqual({ caption: 'hi' });
      expect(word.wordIndicators.codes).toEqual(indicators);
      expect(word.glyphs.map((glyph) => glyph.options)).toEqual(Array(characters).fill(undefined));
    });

    it('keeps the head marker of a word that ends in a block', () => {
      expect(groupsOf('B937^/B291;;B81{hi}')[0].glyphs.map((glyph) => glyph.isHeadGlyph)).toEqual([true, undefined]);
    });
  });

  describe('when one place is given several captions', () => {
    it('keeps the first block and names the second', () => {
      expect(groupsOf('B313{a}{b}')[0].options).toEqual({ caption: 'a' });
      expect(warningsOf('B313{a}{b}', 'MULTIPLE_CAPTIONS')).toEqual([{
        code: 'MULTIPLE_CAPTIONS',
        message: 'One place takes one caption, so "{b}" is ignored. A caption written as an option beats a {...} block, and the first block written wins.',
        source: '{b}',
      }]);
    });

    it('names every block after the first', () => {
      expect(sourcesOf('B313{a}{b}{c}', 'MULTIPLE_CAPTIONS')).toEqual(['{b}', '{c}']);
    });

    it('keeps a caption written as a word option over a block', () => {
      expect(groupsOf('[caption=a]|B313{b}')[0].options).toEqual({ caption: 'a' });
      expect(sourcesOf('[caption=a]|B313{b}', 'MULTIPLE_CAPTIONS')).toEqual(['{b}']);
    });

    it('keeps a caption written as a character option over a block on that character', () => {
      expect(groupsOf('[caption=x]B313{a}/B291')[0].glyphs[0].options).toEqual({ caption: 'x' });
      expect(sourcesOf('[caption=x]B313{a}/B291', 'MULTIPLE_CAPTIONS')).toEqual(['{a}']);
    });

    it('gives no such warning for one block', () => {
      expect(sourcesOf('B313{a}', 'MULTIPLE_CAPTIONS')).toEqual([]);
    });
  });

  describe('when a block ends a character that does not end its word', () => {
    it('keeps the caption in the options of that character, not of the word', () => {
      const [word] = groupsOf('B313{a}/B291');

      expect(word.options).toBeUndefined();
      expect(word.glyphs.map((glyph) => glyph.options)).toEqual([{ caption: 'a' }, undefined]);
    });

    it('gives the same word as the caption written in a character bracket', () => {
      expect(groupsOf('B313{a}/B291')).toEqual(groupsOf('[caption=a]B313/B291'));
    });

    it('adds the caption to the options a character bracket writes', () => {
      expect(groupsOf('[color=red]B313{a}/B291')[0].glyphs[0].options).toEqual({ color: 'red', caption: 'a' });
    });

    it('keeps the caption on the character when the character starts with a part bracket', () => {
      const [character] = groupsOf('[color=red]>B313{a}/B291')[0].glyphs;

      // note: `[...]>` styles the part, so the block has no character bracket to ride on
      expect(character.options).toEqual({ caption: 'a' });
      expect(character.parts[0].options).toEqual({ color: 'red' });
    });

    it('reads nothing but the caption out of the block', () => {
      expect(BlissParser.fromString('B313{color=red}/B291')._parseWarnings.map((w) => w.code))
        .toEqual(['UNSUPPORTED_TEXT_BLOCKS']);
      expect(groupsOf('B313{color=red}/B291')[0].glyphs[0].options).toEqual({ caption: 'color=red' });
    });

    it('is reported by the build as a misplaced caption', () => {
      expect(reportsOf('[caption=a]B313/B291')).toEqual([['MISPLACED_CAPTION', 'caption=a']]);
      expect(reportsOf('B313{a}/B291')).toContainEqual(['MISPLACED_CAPTION', 'caption=a']);
    });
  });

  describe('when a caption is written on a part', () => {
    it('keeps the caption in the options of the part and reports it at build', () => {
      expect(groupsOf('B313;[caption=a]>B81')[0].glyphs[0].parts[1].options).toEqual({ caption: 'a' });
      expect(reportsOf('B313;[caption=a]>B81')).toEqual([['MISPLACED_CAPTION', 'caption=a']]);
    });
  });

  describe('when a block stands where a character belongs and none is written', () => {
    it.each(['{hi}/B313', 'B313/{hi}'])('reads %s as if the block were not written', (input) => {
      expect(groupsOf(input)).toEqual(groupsOf('B313'));
    });

    it.each(['{hi}/B313', 'B313/{hi}'])('names the dropped block of %s', (input) => {
      expect(warningsOf(input, 'MISPLACED_CAPTION')).toEqual([{
        code: 'MISPLACED_CAPTION',
        message: 'Caption "{hi}" ignored: it is written where a character belongs and no character is written there. A caption goes at the end of its word.',
        source: '{hi}',
      }]);
    });

    it('reads a block between two characters as if it were not written', () => {
      expect(groupsOf('B313/{hi}/B291')).toEqual(groupsOf('B313/B291'));
      expect(sourcesOf('B313/{a}/{b}/B291', 'MISPLACED_CAPTION')).toEqual(['{a}', '{b}']);
    });

    it('leaves no empty place behind in a later warning that quotes the word', () => {
      expect(sourcesOf('{hi}/B313^/B291^', 'MULTIPLE_HEAD_MARKERS')).toEqual(['B313^/B291^']);
    });

    it('keeps the word options written before the dropped block', () => {
      expect(groupsOf('[color=red]|{hi}/B313')).toEqual(groupsOf('[color=red]|B313'));
    });
  });

  describe('when the word holds no character at all', () => {
    it('keeps the caption on the empty word', () => {
      expect(groupsOf('{hi}')).toEqual([{ glyphs: [], options: { caption: 'hi' } }]);
    });

    it('keeps the empty word in its place between other words', () => {
      const groups = groupsOf('B313//{hi}//B291');

      expect(groups).toHaveLength(5);
      expect(groups[2]).toEqual({ glyphs: [], options: { caption: 'hi' } });
    });

    it('drops no block, so the parser names none', () => {
      expect(sourcesOf('{hi}', 'MISPLACED_CAPTION')).toEqual([]);
    });

    it.each(['{hi}', 'B313//{hi}', 'B313//{hi}//B291'])('is reported by the build of %s as a misplaced caption', (input) => {
      expect(reportsOf(input)).toContainEqual(['MISPLACED_CAPTION', 'caption=hi']);
    });

    it.each(['{hi}', 'B313//{hi}//B291'])('reads the save of %s back as the same words', (input) => {
      expect(groupsOf(new BlissSVGBuilder(input).toString())).toEqual(groupsOf(input));
    });
  });

  describe('when a } is followed by something that closes no block', () => {
    it('reads the braces as the unknown code they are', () => {
      const [word] = groupsOf('B313{hi};;B86');

      expect(word.options).toBeUndefined();
      expect(word.glyphs[0].parts).toEqual([{ error: 'Invalid format: B313{hi}', errorSource: 'B313{hi}' }]);
      expect(word.wordIndicators.codes).toEqual(['B86']);
    });
  });

  describe('when a block is written on a space', () => {
    it('gets the report any option on a space gets and is not kept', () => {
      const builder = new BlissSVGBuilder('TSP{a}');

      expect(builder.warnings.map((w) => [w.code, w.source])).toContainEqual(['MISPLACED_SPACE_DECORATION', '[caption=a]']);
      expect(builder.toString()).not.toContain('caption');
    });
  });

  describe('when a caption holds a line break', () => {
    it('keeps the line break in the caption', () => {
      expect(groupsOf('B313{a\nb}')[0].options).toEqual({ caption: 'a\nb' });
    });

    it('is reported by the build once', () => {
      const lineBreaks = reportsOf('B313{a\nb\nc}').filter(([code]) => code === 'UNSUPPORTED_LINE_BREAK');

      expect(lineBreaks).toEqual([['UNSUPPORTED_LINE_BREAK', 'caption=a\nb\nc']]);
    });

    it('gives no line-break report for a caption on one line', () => {
      expect(reportsOf('[caption=a b]|B313')).toEqual([]);
    });
  });
});
