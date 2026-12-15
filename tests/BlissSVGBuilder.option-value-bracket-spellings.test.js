import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins how a bracket on its own and a backslash are written inside a quoted
 * option value, what a save writes for any value, and how strings saved by
 * earlier versions read.
 *
 * Covers:
 * - Inside quote marks `\u005B` is a `[`, `\u005D` a `]` and `\u005C` a
 *   backslash, in either letter case, read in one pass. Outside quote marks
 *   the same characters are ordinary text.
 * - Inside quote marks a quote mark with a backslash before it is text, with
 *   no pairing of backslashes; where nothing else closes the value, a mark
 *   that ends the entry closes it, backslash or not.
 * - A save writes a bracket with no partner as `\u005B` / `\u005D`, and a
 *   backslash as `\u005C` only at the end of a quoted value, before a quote
 *   mark and before one of the three spellings; a value with paired brackets
 *   is written as before. Every value reads back as itself.
 * - Strings saved by 1.0.0 and 1.1.0: a quoted value with a `;` and an
 *   escaped quote mark, and one that ends in a backslash, read back; one
 *   that holds a bracket on its own is reported.
 * - A `]` or `[` on its own between quote marks, as it was written before
 *   brackets were counted in pairs, at every scope: reported, and none of
 *   its bracket's options kept.
 *
 * Does NOT cover:
 * - Where a bracket ends and what a pair is, see
 *   `BlissSVGBuilder.option-value-bracket-pairs.test.js`.
 * - Which values a save quotes at all, see
 *   `BlissSVGBuilder.option-value-quoting.test.js`.
 * - The round trip of generated values, see
 *   `BlissSVGBuilder.option-value-saves.property.test.js`.
 */
describe('BlissSVGBuilder option-value bracket spellings', () => {
  const titleOf = (input) => new BlissSVGBuilder(input).toJSON().options.svgTitle;
  const savedTitle = (svgTitle) => new BlissSVGBuilder('B313', { svgTitle }).toString();
  const BACKSLASH = '\\';

  describe('when a quoted value writes a bracket on its own', () => {
    it.each([
      ['[svg-title="Well done :\\u005D"]||B313', 'Well done :]'],
      ['[svg-title="Sad :\\u005B"]||B313', 'Sad :['],
      ["[svg-title='Well done :\\u005D']||B313", 'Well done :]'],
      ['[svg-title="\\u005d and \\u005b"]||B313', '] and ['],
      ['[svg-title="a\\u005Cb"]||B313', `a${BACKSLASH}b`],
      ['[svg-title="a\\u005cb"]||B313', `a${BACKSLASH}b`],
      // pins the one pass: the backslash a spelling gives starts no other spelling
      ['[svg-title="\\u005Cu005D"]||B313', `${BACKSLASH}u005D`],
      ['[svg-title="\\u005C\\u005D"]||B313', `${BACKSLASH}]`],
      ['[svg-title="\\u005E \\u00e9 \\n"]||B313', `${BACKSLASH}u005E ${BACKSLASH}u00e9 ${BACKSLASH}n`],
    ])('reads %s as the title %s and reports nothing', (input, title) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().options.svgTitle).toBe(title);
    });

    it('reads the same characters as ordinary text outside quote marks', () => {
      const builder = new BlissSVGBuilder('[data-path=C:\\u005Data;data-dir=C:\\dir\\]B313');
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].glyphs[0].options).toEqual({ 'data-path': `C:${BACKSLASH}u005Data`, 'data-dir': `C:${BACKSLASH}dir${BACKSLASH}` });
    });
  });

  describe('when a quote mark follows a backslash inside a quoted value', () => {
    it.each([
      ['[svg-title="\\"Hi\\" she said"]||B313', '"Hi" she said'],
      ["[svg-title='it\\'s']||B313", "it's"],
      // note: backslashes are not paired, so the mark behind two of them is text too
      ['[svg-title="a\\\\"b"]||B313', `a${BACKSLASH}"b`],
      ['[svg-title="a;b\\"]||B313', `a;b${BACKSLASH}`],
      ['[svg-title="a;b\\\\"]||B313', `a;b${BACKSLASH}${BACKSLASH}`],
      ['[svg-title="a\\" ;color=red]||B313', `a${BACKSLASH}`],
      ['[svg-title="\\""]||B313', '"'],
    ])('reads %s as the title %s', (input, title) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().options.svgTitle).toBe(title);
    });

    it('closes at the mark that ends the entry where the first plain mark does not', () => {
      const builder = new BlissSVGBuilder('[svg-title="a\\";color="red"x]||B313');
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['MALFORMED_QUOTED_VALUE']);
      expect(builder.toJSON().options).toEqual({ svgTitle: `a${BACKSLASH}` });
    });

    it('refuses a value whose only closing mark stands inside a pair', () => {
      const builder = new BlissSVGBuilder('[svg-title="a[b"]c;color=red]||B313');
      expect(builder.warnings.map((warning) => `${warning.code} ${warning.source}`)).toEqual(['MALFORMED_QUOTED_VALUE svg-title="a[b"]c']);
      expect(builder.toJSON().options).toEqual({ color: 'red' });
    });

    it('refuses it too where a ; stands right behind that mark', () => {
      // pins the closing mark being looked for outside every pair: taken
      // inside one, the value would end at that mark and keep a "[" on its own
      const builder = new BlissSVGBuilder('[svg-title="a[b";x];color=red]||B313');
      expect(builder.warnings.map((warning) => `${warning.code} ${warning.source}`)).toEqual(['MALFORMED_QUOTED_VALUE svg-title="a[b";x]']);
      expect(builder.toJSON().options).toEqual({ color: 'red' });
      expect(builder.toString()).toBe('[color=red]||B313');
    });

    it.each([
      ['a tab', '[svg-title=\t"x y";color=red]||B313'],
      ['a line break', '[svg-title=\n"x y";color=red]||B313'],
    ])('reads a value as wrapped where %s stands between the = and its quote mark', (_, input) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().options).toEqual({ svgTitle: 'x y', color: 'red' });
    });
  });

  describe('when a value given as data is saved', () => {
    it.each([
      ['Well done :]', '[svg-title="Well done :\\u005D"]||B313'],
      ['Sad :[', '[svg-title="Sad :\\u005B"]||B313'],
      [':] and [3] and :[', '[svg-title=":\\u005D and [3] and :\\u005B"]||B313'],
      ['][', '[svg-title="\\u005D\\u005B"]||B313'],
      ['See footnote [3]', '[svg-title="See footnote [3]"]||B313'],
      ['{"a":[1,2]}', '[svg-title="{\\"a\\":[1,2]}"]||B313'],
      [`a;b${BACKSLASH}`, '[svg-title="a;b\\u005C"]||B313'],
      [`say ${BACKSLASH}"hi${BACKSLASH}"; bye`, '[svg-title="say \\u005C\\"hi\\u005C\\"; bye"]||B313'],
      [`;${BACKSLASH}u005D ${BACKSLASH}u005b ${BACKSLASH}u005C`, '[svg-title=";\\u005Cu005D \\u005Cu005b \\u005Cu005C"]||B313'],
      [`;C:${BACKSLASH}dir${BACKSLASH}file ${BACKSLASH}]`, '[svg-title=";C:\\dir\\file \\\\u005D"]||B313'],
      [`C:${BACKSLASH}u005Data`, '[svg-title=C:\\u005Data]||B313'],
      ['red;margin=2]||[color=blue', '[svg-title="red;margin=2\\u005D||\\u005Bcolor=blue"]||B313'],
    ])('writes the title %s as %s, which reads back as the title', (svgTitle, saved) => {
      expect(savedTitle(svgTitle)).toBe(saved);
      expect(titleOf(saved)).toBe(svgTitle);
    });

    it('reads a saved value with a bracket on its own back with no report', () => {
      const reloaded = new BlissSVGBuilder(savedTitle('Well done :]'));
      expect(reloaded.warnings).toEqual([]);
      expect(reloaded.toString()).toBe('[svg-title="Well done :\\u005D"]||B313');
    });

    it('keeps the value of a saved injection as data on reload', () => {
      const builder = new BlissSVGBuilder('B291');
      builder.glyph(0).setOptions({ color: 'red;margin=2]||[color=blue' });
      const reloaded = new BlissSVGBuilder(builder.toString());
      expect(builder.toString()).toBe('[color="red;margin=2\\u005D||\\u005Bcolor=blue"]B291');
      expect(reloaded.toJSON().options).toEqual({});
      expect(reloaded.toJSON().groups[0].glyphs[0].options.color).toBe('red;margin=2]||[color=blue');
      expect(reloaded.svgCode).toBe(builder.svgCode);
    });
  });

  describe('when a string saved by 1.0.0 or 1.1.0 is read', () => {
    it('reads back a value with a ; and a backslash before a quote mark', () => {
      // regression: the branch paired backslashes for a while and read neither this save nor its own
      const saved = '[data-j="{\\"say\\":\\"hi; \\\\"x\\\\"\\"}"]B313';
      const builder = new BlissSVGBuilder(saved);
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].glyphs[0].options['data-j']).toBe('{"say":"hi; \\"x\\""}');
      expect(new BlissSVGBuilder(builder.toString()).toJSON()).toEqual(builder.toJSON());
    });

    it('reads back a quoted value that ends in a backslash and saves it with the spelling', () => {
      const builder = new BlissSVGBuilder('[svg-title="a;b\\"]||B313');
      expect(builder.toJSON().options.svgTitle).toBe(`a;b${BACKSLASH}`);
      expect(builder.toString()).toBe('[svg-title="a;b\\u005C"]||B313');
    });

    it.each([
      ['[svg-title="Well done :]"]||B313', 'MALFORMED_GLOBAL_OPTIONS [svg-title="Well done :]"]'],
      ['[caption="Sad :["]|B313', 'MALFORMED_GROUP_OPTIONS [caption="Sad:["]'],
    ])('reports the save %s of a value with a bracket on its own and leaves its options out', (saved, report) => {
      const builder = new BlissSVGBuilder(saved);
      expect(builder.warnings.map((warning) => `${warning.code} ${warning.source}`)).toEqual([report]);
      expect(builder.toJSON()).toEqual(new BlissSVGBuilder('B313').toJSON());
    });

    // note: each input was pinned as one quoted value before brackets were
    // counted in pairs; the tests that pinned them now write the spelling
    it.each([
      ['[k="a[b"]||B291', ['MALFORMED_GLOBAL_OPTIONS [k="a[b"]'], 'B291'],
      ['[k="a]b"]||B291', ['MALFORMED_GLOBAL_OPTIONS [k="a]b"]'], 'B291'],
      ['[k="]"][x=2]||B291', ['MALFORMED_GLOBAL_OPTIONS [k="]"][x=2]'], 'B291'],
      ['[k="a]b"][x=2]||B291', ['MALFORMED_GLOBAL_OPTIONS [k="a]b"][x=2]'], 'B291'],
      ['[k={a[b}]||B291', ['MALFORMED_GLOBAL_OPTIONS [k={a[b}]'], 'B291'],
      ['[k="]["]||B291', ['MULTIPLE_OPTION_BRACKETS [k="]["]', 'MALFORMED_QUOTED_VALUE k="'], 'B291'],
      ['[k="]["]|B291', ['MULTIPLE_OPTION_BRACKETS [k="]["]', 'MALFORMED_QUOTED_VALUE k="'], 'B291'],
      ['[svg-title="a;b]c"]||B313', ['MALFORMED_GLOBAL_OPTIONS [svg-title="a;b]c"]'], 'B313'],
      ["[svg-title='a;b]c']||B313", ["MALFORMED_GLOBAL_OPTIONS [svg-title='a;b]c']"], 'B313'],
      ['[color=red;svg-title="a;b]c"]||B313', ['MALFORMED_GLOBAL_OPTIONS [color=red;svg-title="a;b]c"]'], 'B313'],
      // note: the text outside a bracket is quoted without its spaces
      ["[svg-title='it\\'s ] okay']||B291", ["MALFORMED_GLOBAL_OPTIONS [svg-title='it\\'s ]okay']"], 'B291'],
      ['[k="it\\"s ] ok"]||B291', ['MALFORMED_GLOBAL_OPTIONS [k="it\\"s ]ok"]'], 'B291'],
      ["[data-t='a]b']>B291", ["MALFORMED_QUOTED_VALUE data-t='a", "UNKNOWN_CODE b']>B291"], ''],
      ['S8;[data-x="a]b"]C8', ['MISPLACED_CHARACTER_OPTION [data-x="a]b"]C8', 'UNKNOWN_CODE b"]C8'], ''],
      ['B303;;[data-t="a]b"]>B81', ['MISPLACED_CHARACTER_OPTION [data-t="a]b"]>B81', 'UNKNOWN_CODE b"]>B81'], 'B303'],
      ['B303;;[data-t="a]>b"]>B81', ['UNKNOWN_CODE b"]>B81'], 'B303'],
      ['B303;;[margin=2;data-t="a]>b"]>B81', ['MALFORMED_QUOTED_VALUE data-t="a', 'MISPLACED_GLOBAL_OPTION margin=2', 'UNKNOWN_CODE b"]>B81'], 'B303'],
      ['B303;;[data-t="a]b"]B81', ['MISPLACED_CHARACTER_OPTION [data-t="a]b"]B81', 'UNKNOWN_CODE b"]B81'], 'B303'],
      ['B303;;[data-t="a];b"]>B81', ['UNKNOWN_CODE ', 'UNKNOWN_CODE b"]>B81'], 'B303'],
      ['B303;;[data-t="a[b"]>B81;B86', ['UNKNOWN_CODE [data-t="a[b"]>B81'], 'B303;;B86'],
      ['B303;;[data-t="a\\"[b"]>B81;B86', ['UNKNOWN_CODE [data-t="a\\"[b"]>B81'], 'B303;;B86'],
    ])('reports %s, written the old way, and keeps none of its options', (input, reported, saved) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings.map((warning) => `${warning.code} ${warning.source}`)).toEqual(reported);
      expect(builder.toString()).toBe(saved);
      expect(builder.svgCode).not.toMatch(/data-[tx]=|<title/);
    });

    it('reads the old save of a value that spells brackets as the brackets it spells, with a report', () => {
      // note: the one old save that does more than lose an option; a save made since writes \u005D and \u005B
      const builder = new BlissSVGBuilder('[color="red;margin=2]||[color=blue"]B291');
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['MALFORMED_QUOTED_VALUE']);
      expect(builder.toJSON().options).toEqual({ margin: '2' });
    });
  });
});
