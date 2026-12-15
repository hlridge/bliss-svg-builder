import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins what becomes of an option value written in a bracket that starts with
 * a quote mark: it is one wrapped value, or the option is refused, and that
 * is decided inside the value's own bracket.
 *
 * Covers:
 * - `MALFORMED_QUOTED_VALUE`: a value whose first character is a quote mark
 *   and that is not wrapped whole in a pair of that mark is refused. The
 *   option is left out of the picture and of both saves, reported once as
 *   written with the spelling to write, and the rest of the bracket and the
 *   word are read as they stand, at every scope a bracket is read at (global,
 *   word, character, part, a definition's own bracket, the `;;` list).
 * - A lone quote mark as a value is refused, and is not an empty value.
 * - A value that starts with a quote mark and whose bracket ends before a
 *   mark of its kind: the bracket ends at its own `]`, so the value is
 *   refused there and a later bracket is read as it stands. These inputs
 *   were once read as one quoted value running into the later bracket.
 * - A `]` or `[` on its own between the quote marks of one bracket: the
 *   bracket is reported as malformed, or as two brackets where both are
 *   whole, and its options are left out.
 * - Controls: a wrapped value, a quote mark elsewhere in a value, a quote
 *   mark in a key, a value given as data (`setOptions`) and its save, and a
 *   quoted pair of brackets are not reported.
 *
 * Does NOT cover:
 * - Where a bracket ends around a quote mark, see
 *   `BlissSVGBuilder.option-value-quote-start.test.js`.
 * - What the writer quotes and the round trip of quoted values, see
 *   `BlissSVGBuilder.option-value-quoting.test.js`.
 * - `AMBIGUOUS_OPTION_VALUE`, the report for a value that reads as one
 *   value and looks like two (`[caption='tis;svg-title=the dogs']`), and
 *   where a bracket ends, see
 *   `BlissSVGBuilder.option-value-bracket-pairs.test.js`.
 * - How a bracket on its own is written inside quote marks, see
 *   `BlissSVGBuilder.option-value-bracket-spellings.test.js`.
 */
describe('BlissSVGBuilder option-value quote reports', () => {
  const reports = (builder) => builder.warnings.map((warning) => `${warning.code} ${warning.source}`);
  const reportsOf = (input) => reports(new BlissSVGBuilder(input));

  beforeAll(() => {
    BlissSVGBuilder.define({
      QREP_OWN: { codeString: "[data-t='tis]B291" },
      QREP_TWO: { codeString: "[data-t='a]b[c=d']B291" },
    });
  });
  afterAll(() => {
    BlissSVGBuilder.removeDefinition('QREP_OWN');
    BlissSVGBuilder.removeDefinition('QREP_TWO');
  });

  describe('when a value starts with a quote mark and is not one wrapped value', () => {
    it.each([
      ["[svg-title='tis]||B313", "svg-title='tis", 'B313'],
      ["[caption='tis]|B313", "caption='tis", 'B313'],
      ["[data-t='tis]B313", "data-t='tis", 'B313'],
      // note: read as the same part bracket left empty, which is not quite a bare B313
      ["[data-t='tis]>B313", "data-t='tis", '[]>B313'],
      ["B313;[data-t='tis]>B81", "data-t='tis", 'B313;B81'],
      ["[caption='tis]|B313//[caption=don't]|B291", "caption='tis", "B313//B291{don't}"],
    ])('refuses the option of %s, reports it once as written and reads the rest', (input, source, rest) => {
      const builder = new BlissSVGBuilder(input);
      expect(reports(builder)).toEqual([`MALFORMED_QUOTED_VALUE ${source}`]);
      expect(builder.toString()).toBe(new BlissSVGBuilder(rest).toString());
      expect(builder.toJSON()).toEqual(new BlissSVGBuilder(rest).toJSON());
      expect(builder.svgCode).toBe(new BlissSVGBuilder(rest).svgCode);
    });

    it('reports a definition whose own bracket writes such a value where it is used', () => {
      const builder = new BlissSVGBuilder('QREP_OWN/B313');
      expect(reports(builder)).toEqual(["MALFORMED_QUOTED_VALUE data-t='tis"]);
      expect(builder.toJSON().groups[0].glyphs[0].parts[0].options).toBeUndefined();
    });

    it('keeps a ;; list as written, so it draws without the option and its save reports again', () => {
      // note: the codes behind ;; are saved as they were written, not as read
      const builder = new BlissSVGBuilder("B313;;[data-t='tis]>B81");
      expect(reports(builder)).toEqual(["MALFORMED_QUOTED_VALUE data-t='tis"]);
      expect(builder.toString()).toBe("B313;;[data-t='tis]>B81");
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B313;;B81').svgCode);
      expect(reports(new BlissSVGBuilder(builder.toString()))).toEqual(reports(builder));
    });

    it('reports a list given to applyIndicators() as the same list in a string', () => {
      const api = new BlissSVGBuilder('B313');
      api.group(0).applyIndicators("[data-t='tis]>B81");
      expect(reports(api)).toEqual(reportsOf("B313;;[data-t='tis]>B81"));
    });

    it('draws the wrapped spelling with the mark as text, unreported', () => {
      const wrapped = new BlissSVGBuilder(`[caption="'tis"]|B313`);
      expect(wrapped.toJSON().groups[0].options.caption).toBe("'tis");
      expect(wrapped.warnings).toEqual([]);
    });

    it('says how to write the text', () => {
      const [warning] = new BlissSVGBuilder("[caption='tis]|B313").warnings;
      expect(warning.message).toBe(
        `The value of "caption" starts with a quote mark that does not wrap it ('tis), so the option is refused. `
        + `To write that text, wrap the value in quote marks: [caption="'tis"].`,
      );
    });

    it('writes the wrapped spelling of a value that starts with a double quote mark', () => {
      const builder = new BlissSVGBuilder('[svg-title="red]||B313');
      const [warning] = builder.warnings;
      expect(warning.code).toBe('MALFORMED_QUOTED_VALUE');
      expect(warning.source).toBe('svg-title="red');
      expect(warning.message).toContain('wrap the value in quote marks: [svg-title="\\"red"].');
      expect(builder.toJSON().options.svgTitle).toBeUndefined();
    });

    it.each([
      ['"'],
      ["'"],
    ])('refuses a lone %s and does not read it as an empty value', (mark) => {
      // regression: a value of one quote mark was read as an empty quoted value
      const builder = new BlissSVGBuilder(`[svg-title=${mark}]||B313`);
      expect(builder.toJSON().options.svgTitle).toBeUndefined();
      expect(reports(builder)).toEqual([`MALFORMED_QUOTED_VALUE svg-title=${mark}`]);
    });

    it.each([
      ['[svg-title="x"y]||B313', 'svg-title="x"y'],
      ['[svg-title="x" "y"]||B313', 'svg-title="x" "y"'],
      ["[svg-title='x'y]||B313", "svg-title='x'y"],
      ["[svg-title='x' 'y']||B313", "svg-title='x' 'y'"],
      [`[svg-title='tis"]||B313`, `svg-title='tis"`],
    ])('refuses %s, whose marks do not wrap the whole value', (input, source) => {
      const builder = new BlissSVGBuilder(input);
      expect(reports(builder)).toEqual([`MALFORMED_QUOTED_VALUE ${source}`]);
      expect(builder.toJSON().options.svgTitle).toBeUndefined();
    });

    it('reports the value without the spaces written around it', () => {
      expect(reportsOf("[caption = 'tis ]|B313")).toEqual(["MALFORMED_QUOTED_VALUE caption='tis"]);
    });

    it('refuses that one option and keeps the others of its bracket', () => {
      const builder = new BlissSVGBuilder("[color=red;data-t='tis;data-u=5]B313");
      expect(reports(builder)).toEqual(["MALFORMED_QUOTED_VALUE data-t='tis"]);
      expect(builder.toJSON().groups[0].glyphs[0].options).toEqual({ color: 'red', 'data-u': '5' });
    });

    it('refuses each of two brackets that each start a value with a quote mark', () => {
      const builder = new BlissSVGBuilder("[caption='tis]|B313//[caption='em]|B291");
      expect(reports(builder)).toEqual([
        "MALFORMED_QUOTED_VALUE caption='tis",
        "MALFORMED_QUOTED_VALUE caption='em",
      ]);
      expect(builder.toString()).toBe('B313//B291');
    });
  });

  describe('when a quote mark in a bracket is not the unwrapped start of a value', () => {
    it.each([
      [`[caption="'tis"]|B313`],
      ["[svg-title='red']||B313"],
      ['[svg-title="red"]||B313'],
      ['[svg-title=""]||B313'],
      ["[svg-title='']||B313"],
      ["[caption=don't]|B313"],
      ["[caption=the dogs']|B313"],
      ['[svg-title=5"]||B313'],
      [`[svg-title="say \\"hi\\""]||B313`],
      ["[svg-title='it\\'s']||B313"],
    ])('reports nothing for %s', (input) => {
      expect(reportsOf(input)).toEqual([]);
    });

    it('reports a quote mark in a key as the refused name it is, and nothing more', () => {
      expect(reportsOf("['tis]B313")).toEqual(["UNSAFE_ATTRIBUTE_NAME 'tis"]);
    });

    it('reports nothing for a value given as data, nor for its save read back', () => {
      const builder = new BlissSVGBuilder('B291');
      builder.glyph(0).setOptions({ 'data-t': "'tis" });
      expect(builder.warnings).toEqual([]);
      expect(builder.toString()).toBe(`[data-t="'tis"]B291`);
      expect(new BlissSVGBuilder(builder.toString()).warnings).toEqual([]);
    });
  });

  describe('when a value starts with a quote mark and its bracket ends before a mark of its kind', () => {
    // note: each of these was once read as ONE quoted value that ran from its
    // bracket into a later one; a bracket ends at its own `]` whatever the
    // quote marks, so the first value is refused where it stands
    it.each([
      ["[caption='tis]|B313//[caption=the dogs']|B291", ["MALFORMED_QUOTED_VALUE caption='tis"], "B313//B291{the dogs'}"],
      ['[caption="Hello]|B313//[caption=world"]|B291', ['MALFORMED_QUOTED_VALUE caption="Hello'], 'B313//B291{world"}'],
      ["[data-t='tis]B313/[data-t=the dogs']B291", ["MALFORMED_QUOTED_VALUE data-t='tis"], `B313/[data-t="the dogs'"]B291`],
      ["[caption='tis]|B313//[grid;caption=the dogs']|B291", ["MALFORMED_QUOTED_VALUE caption='tis", 'MISPLACED_GLOBAL_OPTION grid'], "B313//B291{the dogs'}"],
      ["[caption='tis]|B313{a}/!x!//[caption=the dogs']|B291", ['MISPLACED_CAPTION caption=a', "MALFORMED_QUOTED_VALUE caption='tis"], "[caption=a]B313/!x!//B291{the dogs'}"],
      ['QREP_TWO/B313', ["MALFORMED_QUOTED_VALUE data-t='a", "UNKNOWN_CODE b[c=d']B291"], 'B313'],
      ['[caption="a]|B313//[color=red]|B291//[caption=b"]|B291', ['MALFORMED_QUOTED_VALUE caption="a'], 'B313//[color=red]|B291//B291{b"}'],
    ])('refuses the first value of %s and reads each later bracket as it stands', (input, reported, saved) => {
      const builder = new BlissSVGBuilder(input);
      expect(reports(builder)).toEqual(reported);
      expect(builder.toString()).toBe(saved);
    });

    it('reads the words apart, the later caption with its mark as text', () => {
      const builder = new BlissSVGBuilder("[caption='tis]|B313//[caption=the dogs']|B291");
      const words = builder.toJSON().groups.filter((group) => !group.glyphs[0].parts.some((part) => part.codeName === 'TSP'));
      expect(words.map((group) => group.options)).toEqual([undefined, { caption: "the dogs'" }]);
    });
  });

  describe('when a bracket stands on its own between the quote marks of one bracket', () => {
    // note: each of these was once one quoted value holding the brackets as
    // text; such a bracket is now written by its spelling inside the marks
    it.each([
      ['[svg-title="a]b[c[d=e"]||B291'],
      ['[svg-title="a]b[c]d[e=f"]||B291'],
      ['[svg-title="a]b"]||B291'],
      ['[svg-title="a]b[c"]||B291'],
      ['[svg-title="a=b]c"]||B291'],
      ['[svg-title="a]b[c]d=e"]||B291'],
      ['[svg-title="a[b=c"]||B291'],
    ])('reports %s as malformed, quoting the text before the bar, and draws the word', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(reports(builder)).toEqual([`MALFORMED_GLOBAL_OPTIONS ${input.slice(0, -'||B291'.length)}`]);
      expect(builder.toString()).toBe('B291');
    });

    it.each([
      ['[svg-title="a][b="]||B291', 'svg-title="a'],
      ['[svg-title="]["]||B291', 'svg-title="'],
    ])('reports %s, two whole brackets before the bar, as a doubled bracket whose first value is refused', (input, refused) => {
      const builder = new BlissSVGBuilder(input);
      expect(reports(builder)).toEqual([
        `MULTIPLE_OPTION_BRACKETS ${input.slice(0, -'||B291'.length)}`,
        `MALFORMED_QUOTED_VALUE ${refused}`,
      ]);
      expect(builder.toString()).toBe('B291');
    });

    it('reports nothing for a pair of brackets between the marks', () => {
      const builder = new BlissSVGBuilder('[svg-title="[a=b]c"]||B291');
      expect(reports(builder)).toEqual([]);
      expect(builder.toJSON().options.svgTitle).toBe('[a=b]c');
    });
  });
});
