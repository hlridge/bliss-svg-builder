import { describe, it, expect, beforeAll, afterAll } from 'vitest';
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
 *   caption: each of the seven characters that end a line, and no other
 *   blank.
 * - A block in a definition's code string: the caption of the character it
 *   ends, never of a word, kept and reported as a caption written there is.
 *
 * Does NOT cover:
 * - Where a block opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - That no block input gives the UNSUPPORTED_TEXT_BLOCKS warning, see
 *   `BlissParser.text-labels.test.js`.
 * - The value rules and the saves of the `caption` option, see
 *   `BlissSVGBuilder.caption-storage.test.js`; a bare `[caption]`, see
 *   `BlissSVGBuilder.bare-text-option.test.js`.
 * - What `define()` accepts and refuses in a code string that holds a block,
 *   see `BlissSVGBuilder.definition-regions.test.js`.
 * - Drawing a caption (not shipped yet).
 */
describe('BlissParser captions', () => {
  const groupsOf = (input) => BlissParser.fromString(input).groups;
  const warningsOf = (input, code) =>
    (BlissParser.fromString(input)._parseWarnings ?? []).filter((w) => w.code === code);
  const sourcesOf = (input, code) => warningsOf(input, code).map((w) => w.source);
  const reportsOf = (input) => new BlissSVGBuilder(input).warnings.map((w) => [w.code, w.source]);
  // Given as code points, so that none of them stands in this file unseen.
  const LINE_BREAKS = [
    ['a line feed', 0x0A], ['a vertical tab', 0x0B], ['a form feed', 0x0C], ['a carriage return', 0x0D],
    ['a next-line mark', 0x85], ['a line separator', 0x2028], ['a paragraph separator', 0x2029],
  ];
  const BLANKS_ON_ONE_LINE = [['a tab', 0x09], ['a space', 0x20], ['a no-break space', 0xA0]];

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
      expect(word.glyphs.map((glyph) => glyph.parts)).toEqual(
        ['K', 'a', 'r', 'l'].map((text) => [{ codeName: TEXT_PART_CODE, text }]));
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
      expect((BlissParser.fromString('B313{color=red}/B291')._parseWarnings ?? []).map((w) => w.code))
        .toEqual([]);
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

  // regression: the block's stand-in was put before the bare `>`, read there as a
  // part bracket, and the constructor threw on strings the last release drew
  describe('when a block ends a character that starts with a bare > and does not end its word', () => {
    it.each([
      ['>B313{a}/B291', '>[caption=a]B313/B291'],
      ['B972/>B313{a}/B291', 'B972/>[caption=a]B313/B291'],
      ['>B313{}/B291', '>[caption=]B313/B291'],
      ['>B313^{a}/B291', '>[caption=a]B313^/B291'],
      ['>B313:1,2{a}/B291', '>[caption=a]B313:1,2/B291'],
      ['>[color=red]B313{a}/B291', '>[color=red;caption=a]B313/B291'],
      ['>[color=red]>B313{a}/B291', '>[caption=a][color=red]>B313/B291'],
      ['>!é!^{hi}/B972', '>[caption=hi]!é!^/B972'],
      ['>!ab!{hi}/B972', '>[caption=hi]!ab!/B972'],
    ])('reads %s as %s', (block, bracket) => {
      expect(groupsOf(block)).toEqual(groupsOf(bracket));
    });

    it('keeps the caption in the options of that character, not of its part or its word', () => {
      const [word] = groupsOf('>B313{a}/B291');

      // note: a bare `>` is an option region that carries nothing, so the block is no part option
      expect(word.options).toBeUndefined();
      expect(word.glyphs.map((glyph) => glyph.options)).toEqual([{ caption: 'a' }, undefined]);
      expect(word.glyphs[0].parts.map((part) => [part.codeName, part.options])).toEqual([['B313', undefined]]);
    });

    it('adds the caption to the options a character bracket behind the mark writes', () => {
      expect(groupsOf('>[color=red]B313{a}/B291')[0].glyphs[0].options).toEqual({ color: 'red', caption: 'a' });
    });

    it.each([
      ['>B313{a}/B291', 'caption=a'],
      ['>B313{}/B291', 'caption='],
      ['[crop=auto]||>!é!^{hi}/B972', 'caption=hi'],
    ])('is reported by the build of %s as a misplaced caption and nothing else', (input, source) => {
      expect(reportsOf(input)).toEqual([['MISPLACED_CAPTION', source]]);
    });

    // pins that every leading mark stays in front of the block's stand-in: one
    // mark fewer and the character behind a doubled mark would be read
    it.each([
      ['>>B313{a}/B291', '>>B313/B291'],
      ['>>[color=red]B313{a}/B291', '>>[color=red]B313/B291'],
    ])('fails the character of %s as it fails without the block', (block, plain) => {
      expect(reportsOf(block).map(([code]) => code)).toEqual(['UNKNOWN_CODE']);
      expect(reportsOf(plain).map(([code]) => code)).toEqual(['UNKNOWN_CODE']);
      expect(new BlissSVGBuilder(block).toString()).toBe(new BlissSVGBuilder(plain).toString());
    });

    // regression: the block's stand-in sits in front of the code while the
    // parser reads, and was quoted there (`>{a}B313`), where nobody wrote it
    it.each([
      ['>>B313{a}/B291', '>B313'],
      ['>>!hi!{a}/B291', '>!hi!'],
      ['>>B313{a}{b}/B291', '>B313'],
    ])('quotes the failed code of %s as it is quoted without the block', (input, source) => {
      expect(reportsOf(input)).toEqual([['UNKNOWN_CODE', source]]);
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

    it.each(LINE_BREAKS)('reports %s as a line break and keeps it', (_label, codePoint) => {
      const caption = `a${String.fromCharCode(codePoint)}b`;
      const builder = new BlissSVGBuilder(`B313{${caption}}`);
      const lineBreaks = builder.warnings.filter((w) => w.code === 'UNSUPPORTED_LINE_BREAK');

      expect(lineBreaks.map((w) => w.source)).toEqual([`caption=${caption}`]);
      expect(builder.toString()).toBe(`B313{${caption}}`);
    });

    it.each(BLANKS_ON_ONE_LINE)('reports no line break for %s', (_label, codePoint) => {
      const reports = reportsOf(`B313{a${String.fromCharCode(codePoint)}b}`);

      expect(reports.map(([code]) => code)).not.toContain('UNSUPPORTED_LINE_BREAK');
    });

    it('gives no line-break report for a caption on one line', () => {
      expect(reportsOf('[caption=a b]|B313')).toEqual([]);
    });
  });
  describe("when a definition's code string holds a block", () => {
    const definitions = {
      CAPTIONED: { codeString: 'B291{a/b}' },
      CAPTIONEDWORD: { codeString: 'B313{a}/B291' },
      CAPTIONEDEND: { codeString: 'B313/B291{a}' },
      CAPTIONEDMARKED: { codeString: '>B313{a}/B291' },
      CAPTIONEDMARKEDEND: { codeString: 'B313/>B291{a}' },
      CAPTIONEDMARKEDONE: { codeString: '>B291{a/b}' },
      CAPTIONEDSTYLED: { codeString: '[color=red]B313{a}/B291' },
      CAPTIONEDTWICE: { codeString: '[caption=x]B313{a}/B291' },
      CAPTIONEDOWN: { codeString: '[caption=x]B291{a}' },
      CAPTIONEDBLOCKS: { codeString: 'B291{a}{b}' },
      CAPTIONEDTEXT: { codeString: 'B513/!Karl!{a}/B313' },
      CAPTIONALONE: { codeString: '{hi}/B313' },
      CAPTIONONLY: { codeString: '{hi}' },
      CAPTIONSALONE: { codeString: '{hi}{ho}/B313' },
      CAPTIONEDGLYPH: { type: 'glyph', codeString: 'B291;B313{a}' },
      CAPTIONEDSINGLE: { type: 'glyph', codeString: 'B291{a}' },
      CAPTIONEDSLASH: { type: 'glyph', codeString: 'B291{a/b}' },
      CAPTIONEDINDICATOR: { codeString: 'B86{a}' },
      CAPTIONEDLETTER: { codeString: 'Xa{c/d}' },
    };
    const partsOf = (input) => groupsOf(input)[0].glyphs[0].parts;
    const allWarningsOf = (input) =>
      (BlissParser.fromString(input)._parseWarnings ?? []).map((w) => [w.code, w.source]);
    beforeAll(() => { BlissSVGBuilder.define(definitions); });
    afterAll(() => Object.keys(definitions).forEach((name) => BlissSVGBuilder.removeDefinition(name)));

    it('reads a block in a code string of one character as the own caption of the definition', () => {
      const [word] = groupsOf('CAPTIONED');

      // note: a definition is the part it draws, so its own options stand on that part
      expect(word.options).toBeUndefined();
      expect(word.glyphs).toHaveLength(1);
      expect(word.glyphs[0].options).toBeUndefined();
      expect(word.glyphs[0].parts.map((part) => [part.codeName, part.options]))
        .toEqual([['B291', { caption: 'a/b' }]]);
      expect(allWarningsOf('CAPTIONED')).toEqual([]);
    });

    it('reports that caption by the build, as a caption written there in a bracket', () => {
      expect(reportsOf('CAPTIONED')).toEqual([['MISPLACED_CAPTION', 'caption=a/b']]);
    });

    it('writes the caption with the code in a save, and the name in a save that keeps names', () => {
      const builder = new BlissSVGBuilder('CAPTIONED');

      expect([builder.toString(), builder.toString({ preserve: true })]).toEqual(['[caption=a/b]>B291', 'CAPTIONED']);
    });

    it('publishes the code a typed glyph draws, whatever its block holds', () => {
      expect(new BlissSVGBuilder('CAPTIONEDSINGLE').toJSON().groups[0].glyphs[0].codeName).toBe('B291');
    });

    it('draws a typed glyph whose block holds a slash as the one character it is', () => {
      const builder = new BlissSVGBuilder('CAPTIONEDSLASH');

      expect(builder.toJSON().groups[0].glyphs[0].parts).toEqual([{ codeName: 'B291', options: { caption: 'a/b' } }]);
      expect(builder.toString()).toBe('[caption=a/b]>B291');
    });

    it('reads a name of an indicator as the indicator, whatever its block holds', () => {
      expect(partsOf('B313;CAPTIONEDINDICATOR')[1].isIndicator).toBe(true);
    });

    it('reads the name in a ; slot as the one character it is', () => {
      const [, part] = partsOf('B313;CAPTIONED');

      expect([part.codeName, part.options, part.error]).toEqual(['B291', { caption: 'a/b' }, undefined]);
    });

    it('reads a block in a typed glyph as the own caption of the glyph', () => {
      expect(reportsOf('CAPTIONEDGLYPH').map(([code]) => code)).toEqual(['MISPLACED_CAPTION']);
    });

    it('lends the layout of the letter a name stands for, whatever its block holds', () => {
      const character = groupsOf('[color=red]>CAPTIONEDLETTER')[0].glyphs[0];

      expect([character.char, character.isExternalGlyph]).toEqual(['a', true]);
    });

    it('reads a block in a word as the caption of the character it ends', () => {
      expect(groupsOf('CAPTIONEDWORD')).toEqual(groupsOf('[caption=a]B313/B291'));
      expect(groupsOf('CAPTIONEDWORD')[0].glyphs.map((glyph) => glyph.options)).toEqual([{ caption: 'a' }, undefined]);
      expect(reportsOf('CAPTIONEDWORD')).toEqual([['MISPLACED_CAPTION', 'caption=a']]);
    });

    it('never reads a block as the caption of a word, also where it ends the code string', () => {
      const [word] = groupsOf('CAPTIONEDEND');

      expect(word.options).toBeUndefined();
      expect(word.glyphs.map((glyph) => glyph.options)).toEqual([undefined, { caption: 'a' }]);
    });

    // regression: a bare `>` before the character made the constructor throw
    it('reads a block on a character that starts with a bare > as the caption of that character', () => {
      expect(groupsOf('CAPTIONEDMARKED')).toEqual(groupsOf('CAPTIONEDWORD'));
      expect(groupsOf('CAPTIONEDMARKEDEND')).toEqual(groupsOf('CAPTIONEDEND'));
      expect(reportsOf('CAPTIONEDMARKED')).toEqual([['MISPLACED_CAPTION', 'caption=a']]);
    });

    it('reads a block in a code string of one character behind a bare > as the own caption of the definition', () => {
      expect(partsOf('CAPTIONEDMARKEDONE').map((part) => [part.codeName, part.options]))
        .toEqual([['B291', { caption: 'a/b' }]]);
      expect(reportsOf('CAPTIONEDMARKEDONE')).toEqual([['MISPLACED_CAPTION', 'caption=a/b']]);
    });

    it('keeps the block with the options of the bracket on its character', () => {
      expect(groupsOf('CAPTIONEDSTYLED')[0].glyphs[0].options).toEqual({ color: 'red', caption: 'a' });
    });

    // note: one place takes one caption, so a block after a text of several letters
    // stays on its first letter
    it('reads a block on a text of the definition onto the first letter of the text', () => {
      const [, first, ...later] = groupsOf('CAPTIONEDTEXT')[0].glyphs;

      expect(first.options).toEqual({ caption: 'a' });
      expect(first.parts).toEqual([{ codeName: TEXT_PART_CODE, text: 'K' }]);
      expect(later.map((glyph) => [glyph.parts[0].text ?? glyph.glyphCode, glyph.options]))
        .toEqual([['a', undefined], ['r', undefined], ['l', undefined], ['B313', undefined]]);
    });

    it.each([
      ['CAPTIONEDTWICE', '{a}', (word) => word.glyphs[0].options, { caption: 'x' }],
      ['CAPTIONEDOWN', '{a}', (word) => word.glyphs[0].parts[0].options, { caption: 'x' }],
      ['CAPTIONEDBLOCKS', '{b}', (word) => word.glyphs[0].parts[0].options, { caption: 'a' }],
    ])('keeps one caption in %s and names %s as ignored', (input, ignored, optionsOf, kept) => {
      expect(optionsOf(groupsOf(input)[0])).toEqual(kept);
      expect(allWarningsOf(input)).toEqual([['MULTIPLE_CAPTIONS', ignored]]);
    });

    it.each(['CAPTIONALONE', 'CAPTIONONLY'])('drops and names a block of %s that no character stands before', (input) => {
      const characters = groupsOf(input).flatMap((word) => word.glyphs);

      expect(characters.map((glyph) => glyph.options)).toEqual(input === 'CAPTIONALONE' ? [undefined] : []);
      expect(allWarningsOf(input)).toEqual([['MISPLACED_CAPTION', '{hi}']]);
    });

    it('names every block of a slot that writes no character in one report, as written', () => {
      expect(allWarningsOf('CAPTIONSALONE')).toEqual([['MISPLACED_CAPTION', '{hi}{ho}']]);
    });
  });
});
