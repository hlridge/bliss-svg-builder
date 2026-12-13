import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins where a caption is kept: `caption` and `caption-span` are options of
 * the library's own, stored on the element they were written on, saved back
 * where they stood, and reported where no caption can be drawn.
 *
 * Covers:
 * - `caption` and `caption-span` as word options: stored under their names,
 *   saved under them, never emitted as attributes.
 * - `caption` as the whole picture's option.
 * - A word's `text` field in a composition object, the place an earlier
 *   shape of the object kept a caption: read as the word's caption.
 * - The values `caption-span` takes (a whole number, 1 or more) and the bare
 *   `[caption]`, each refused in the words a bad value of its kind gets and
 *   kept in the saves like any readable value.
 * - `MISPLACED_CAPTION` for either key on a character or a part, and for
 *   `caption-span` on the whole picture: kept, saved, reported on every build.
 * - The reports that need the whole line: a count that runs past the last
 *   word, a counted caption that reaches a word with its own, two captioned
 *   words with no space between them, a caption on a space.
 *
 * Does NOT cover:
 * - The `{...}` block spelling and how the parser reads it, see
 *   `BlissParser.captions.test.js`.
 * - Drawing: a caption is stored and saved here, not drawn.
 * - Which spelling a save writes a caption in, see
 *   `BlissSVGBuilder.caption-saves.test.js`.
 * - `splitAt`, `mergeWithNext` and the other calls of a program, see
 *   `ElementHandle.captions.test.js`.
 */

const codes = (builder) => builder.warnings.map((warning) => warning.code);
const captionReports = (builder) => builder.warnings
  .filter((warning) => warning.code === 'MISPLACED_CAPTION')
  .map((warning) => warning.source);
const LINE_CODES = ['OUT_OF_RANGE_CAPTION_SPAN', 'MULTIPLE_CAPTIONS'];
const lineReports = (builder) => builder.warnings
  .filter((warning) => LINE_CODES.includes(warning.code))
  .map((warning) => [warning.code, warning.source]);
const wordOf = (code, options) => ({ options, glyphs: [{ parts: [{ codeName: code }] }] });

describe('BlissSVGBuilder caption storage', () => {
  describe('when a caption is written as a word option', () => {
    it('keeps it in the word\'s options and reports nothing', () => {
      const builder = new BlissSVGBuilder('[caption=hi]|B313');
      expect(builder.toJSON().groups[0].options).toEqual({ caption: 'hi' });
      expect(builder.warnings).toEqual([]);
    });

    it('saves it back as a block after its word, in both saves', () => {
      const builder = new BlissSVGBuilder('[caption=hi there]|B313//B291');
      expect(builder.toString()).toBe('B313{hi there}//B291');
      expect(builder.toString({ preserve: true })).toBe('B313{hi there}//B291');
    });

    it('never writes it into the picture as an attribute', () => {
      const svg = new BlissSVGBuilder('[caption=hi;caption-span=2]|B313//B291').svgCode;
      expect(svg).not.toMatch(/caption[\w-]*=/i);
    });
  });

  describe('when caption-span is written as a word option', () => {
    it('stores it under captionSpan and saves it as caption-span', () => {
      const builder = new BlissSVGBuilder('[caption-span=3]|B313');
      expect(builder.toJSON().groups[0].options).toEqual({ captionSpan: '3' });
      expect(builder.toString()).toBe('[caption-span=3]|B313');
      expect(builder.warnings).toEqual([]);
    });

    it('saves a count set from a program in the bracket spelling', () => {
      const builder = new BlissSVGBuilder('B313//B291');
      builder.group(0).setOptions({ captionSpan: 2, caption: 'hi' });
      expect(builder.toString()).toBe('[caption-span=2]|B313{hi}//B291');
      expect(builder.toJSON().groups[0].options).toEqual({ captionSpan: '2', caption: 'hi' });
    });

    it.each([
      ['1'], ['2'], ['40'], [' 3 '],
    ])('honours the count %j', (count) => {
      expect(new BlissSVGBuilder(`[caption-span=${count}]|B313`).warnings).toEqual([]);
    });

    it.each([
      ['abc', 'INVALID_OPTION_VALUE'],
      ['', 'INVALID_OPTION_VALUE'],
      ['0', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['-1', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['1.5', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['0.999', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['Infinity', 'OUT_OF_RANGE_OPTION_VALUE'],
    ])('refuses the count %j with %s and keeps it in the save', (count, code) => {
      const input = `[caption-span=${count}]|B313`;
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([[code, `caption-span=${count}`]]);
      expect(builder.toString()).toBe(input);
    });

    it('says what a count must be', () => {
      const [fraction] = new BlissSVGBuilder('[caption-span=1.5]|B313').warnings;
      expect(fraction.message).toBe('"caption-span" cannot be 1.5, because it counts words and needs a whole number, 1 or more, so it was ignored: the caption span keeps the value it would have had without it.');
      const [zero] = new BlissSVGBuilder('[caption-span=0]|B313').warnings;
      expect(zero.message).toContain('cannot be 0, because it counts words');
    });

    it('refuses a bare caption-span as a number written without one', () => {
      const builder = new BlissSVGBuilder('[caption-span]|B313');
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([['INVALID_OPTION_VALUE', 'caption-span']]);
    });
  });

  describe('when a caption is written bare', () => {
    it('refuses it as a bare text option is refused, and keeps it in the save', () => {
      const builder = new BlissSVGBuilder('[caption]|B313');
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([['INVALID_OPTION_VALUE', 'caption']]);
      expect(builder.warnings[0].message).toContain('"caption" needs a text value and was written without one');
      expect(builder.toString()).toBe('[caption]|B313');
    });
  });

  describe('when a caption is written for the whole picture', () => {
    it('keeps it in the picture\'s options, saves it there and reports nothing', () => {
      const builder = new BlissSVGBuilder('[caption=Hello, world]||B313//B291');
      expect(builder.toJSON().options).toEqual({ caption: 'Hello, world' });
      expect(builder.toString()).toBe('[caption=Hello, world]||B313//B291');
      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).not.toMatch(/caption[\w-]*=/i);
    });

    it('does not hand it down to the words', () => {
      const builder = new BlissSVGBuilder('[caption=Hello]||B313//B291');
      expect(builder.toJSON().groups.every((group) => group.options === undefined)).toBe(true);
    });
  });

  describe('when a word of a composition object holds a text field', () => {
    const builderOf = (word) => new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ codeName: 'B313' }] }], ...word }] });
    const reports = (builder) => builder.warnings.map((warning) => [warning.code, warning.source]);

    it('reads it as the word\'s caption and writes no text field back', () => {
      const builder = builderOf({ text: 'hi' });
      expect(builder.toJSON().groups[0]).toEqual({ options: { caption: 'hi' }, glyphs: [{ parts: [{ codeName: 'B313' }] }] });
      expect(builder.toString()).toBe('B313{hi}');
      expect(builder.warnings).toEqual([]);
    });

    it('adds it to the options the word has', () => {
      expect(builderOf({ text: 'hi', options: { color: 'red' } }).toJSON().groups[0].options)
        .toEqual({ color: 'red', caption: 'hi' });
    });

    it('reads an empty text as an empty caption', () => {
      expect(builderOf({ text: '' }).toString()).toBe('B313{}');
    });

    it('keeps the caption the options hold and reports the text as a second one', () => {
      const builder = builderOf({ text: 'old', options: { caption: 'new' } });
      expect(builder.toJSON().groups[0].options).toEqual({ caption: 'new' });
      expect(JSON.stringify(builder.toJSON())).not.toContain('old');
      expect(reports(builder)).toEqual([['MULTIPLE_CAPTIONS', 'groups[0].text']]);
      expect(builder.warnings[0].message)
        .toBe('groups[0].text ("old") is left out: the word\'s options hold a caption, and one word takes one caption.');
    });

    it('keeps a caption the options hold bare over the text', () => {
      const builder = builderOf({ text: 'old', options: { caption: true } });
      expect(builder.toJSON().groups[0].options).toEqual({ caption: true });
      expect(reports(builder)).toContainEqual(['MULTIPLE_CAPTIONS', 'groups[0].text']);
    });

    it.each([[5], [true], [['hi']], [{ caption: 'hi' }]])('leaves out a text that is no string (%j) and reports it', (text) => {
      const builder = builderOf({ text });
      expect(builder.toJSON().groups[0]).toEqual({ glyphs: [{ parts: [{ codeName: 'B313' }] }] });
      expect(reports(builder)).toEqual([['MALFORMED_ELEMENT', 'groups[0].text']]);
      expect(builder.warnings[0].message).toBe('groups[0].text is not a string, so it is left out.');
    });

    it.each([[null], [undefined]])('reads a text of %s as none written', (text) => {
      const builder = builderOf({ text });
      expect(builder.toJSON().groups[0]).toEqual({ glyphs: [{ parts: [{ codeName: 'B313' }] }] });
      expect(builder.warnings).toEqual([]);
    });

    it('reads its own JSON back to the same JSON', () => {
      const json = builderOf({ text: 'hi' }).toJSON();
      expect(new BlissSVGBuilder(json).toJSON()).toEqual(json);
    });
  });

  describe('when a caption key is written where no caption can be drawn', () => {
    it.each([
      ['[caption=a]B313', 'caption=a'],
      ['[caption-span=2]B313', 'caption-span=2'],
      ['B313;[caption=a]>B81', 'caption=a'],
      ['B313;[caption-span=2]>B81', 'caption-span=2'],
      ['[caption-span=2]||B313', 'caption-span=2'],
    ])('keeps %j as written and reports MISPLACED_CAPTION', (input, source) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([['MISPLACED_CAPTION', source]]);
      expect(builder.toString()).toBe(input);
      expect(builder.toString({ preserve: true })).toBe(input);
      expect(builder.svgCode).not.toContain('caption');
    });

    it('names the level and where a caption belongs', () => {
      expect(new BlissSVGBuilder('[caption=a]B313').warnings[0].message)
        .toBe('Caption option (caption=a) kept and not drawn at character level: a caption belongs to a word, or to the whole picture.');
      expect(new BlissSVGBuilder('B313;[caption=a]>B81').warnings[0].message)
        .toContain('at part level');
      expect(new BlissSVGBuilder('[caption-span=2]||B313').warnings[0].message)
        .toBe('Caption option (caption-span=2) kept and not acted on at global level: it counts words from the word its caption is written on.');
    });

    it('reports it again on every build, and once only', () => {
      const builder = new BlissSVGBuilder('[caption=a]B313/B291');
      builder.glyph(1).setOptions({ color: 'red' });
      expect(captionReports(builder)).toEqual(['caption=a']);
    });

    it('reports a caption a program sets on a character, and keeps it', () => {
      const builder = new BlissSVGBuilder('B313/B291');
      builder.glyph(0).setOptions({ caption: 'x' });
      expect(captionReports(builder)).toEqual(['caption=x']);
      expect(builder.toString()).toBe('[caption=x]B313/B291');
    });

    it('reports nothing for a caption-span on a word that has no caption', () => {
      expect(codes(new BlissSVGBuilder('[caption-span=2]|B313//B291'))).toEqual([]);
    });

    it('reports a bad value in its own words rather than as misplaced', () => {
      expect(codes(new BlissSVGBuilder('[caption]B313'))).toEqual(['INVALID_OPTION_VALUE']);
    });

    it('reports a bad value on a part in its own words too', () => {
      expect(codes(new BlissSVGBuilder('B291;[caption]>B81'))).toEqual(['INVALID_OPTION_VALUE']);
    });
  });

  describe('when a count runs past the last word', () => {
    it('reports OUT_OF_RANGE_CAPTION_SPAN and keeps the count as written', () => {
      const builder = new BlissSVGBuilder('[caption-span=5]|B313{a}//B291');
      expect(lineReports(builder)).toEqual([['OUT_OF_RANGE_CAPTION_SPAN', 'caption-span=5']]);
      expect(builder.toString()).toBe('[caption-span=5]|B313{a}//B291');
      expect(builder.toJSON().groups[0].options).toEqual({ captionSpan: '5', caption: 'a' });
    });

    it('says how many words there are to cover', () => {
      const report = new BlissSVGBuilder('[caption-span=5]|B313{a}//B291').warnings
        .find((warning) => warning.code === 'OUT_OF_RANGE_CAPTION_SPAN');
      expect(report.message).toBe('"caption-span" counts 5 words from the word it is written on, and the line has 2 from there, so the caption covers those 2.');
    });

    it('says it in the singular where the word it is written on is the only one left', () => {
      const report = new BlissSVGBuilder('[caption-span=3]|B313{hi}').warnings
        .find((warning) => warning.code === 'OUT_OF_RANGE_CAPTION_SPAN');
      expect(report.message).toBe('"caption-span" counts 3 words from the word it is written on, and the line has 1 from there, so the caption covers that one.');
    });

    it.each([
      ['[caption-span=2]|B313{a}//B291'],
      ['[caption-span=1]|B313{a}'],
      ['B313//[caption-span=2]|B291{a}//B513'],
    ])('reports nothing for %s, whose count ends on a written word', (input) => {
      expect(lineReports(new BlissSVGBuilder(input))).toEqual([]);
    });

    it('counts from the word the count is written on', () => {
      expect(lineReports(new BlissSVGBuilder('B313//[caption-span=2]|B291{a}')))
        .toEqual([['OUT_OF_RANGE_CAPTION_SPAN', 'caption-span=2']]);
    });

    it('counts a word that draws nothing, and no space', () => {
      expect(lineReports(new BlissSVGBuilder('[caption-span=2]|B313{a}//ZZZ//B291'))).toEqual([]);
      expect(lineReports(new BlissSVGBuilder('[caption-span=3]|B313{a}//ZZZ//B291'))).toEqual([]);
      expect(lineReports(new BlissSVGBuilder('[caption-span=4]|B313{a}//ZZZ//B291')))
        .toEqual([['OUT_OF_RANGE_CAPTION_SPAN', 'caption-span=4']]);
    });

    it('reports nothing for a count on a word that has no caption', () => {
      expect(new BlissSVGBuilder('[caption-span=5]|B313//B291').warnings).toEqual([]);
    });

    it('leaves a count that is no count to its own report', () => {
      expect(codes(new BlissSVGBuilder('[caption=a;caption-span=1.5]|B313'))).toEqual(['OUT_OF_RANGE_OPTION_VALUE']);
    });

    it('leaves a caption that is refused where it is judged to its own report', () => {
      // pins that a refused caption is none to count from; a mutant that
      // counted from it survived without this
      expect(codes(new BlissSVGBuilder('[caption;caption-span=3]|B313//B291'))).toEqual(['INVALID_OPTION_VALUE']);
    });

    it('reports it again on every build, and once only', () => {
      const builder = new BlissSVGBuilder('[caption-span=5]|B313{a}//B291');
      builder.glyph(0).setOptions({ color: 'red' });
      expect(lineReports(builder)).toEqual([['OUT_OF_RANGE_CAPTION_SPAN', 'caption-span=5']]);
    });

    it('stops reporting once a program adds the words the count asks for', () => {
      const builder = new BlissSVGBuilder('[caption-span=3]|B313{a}//B291');
      builder.addGroup('B513');
      expect(lineReports(builder)).toEqual([]);
    });
  });

  describe('when a counted caption reaches a word that has its own', () => {
    it('reports MULTIPLE_CAPTIONS for the counted one and keeps both', () => {
      const builder = new BlissSVGBuilder('[caption-span=2]|B513/B10{a}//B464{b}');
      expect(lineReports(builder)).toEqual([['MULTIPLE_CAPTIONS', 'caption=a']]);
      expect(builder.toString()).toBe('[caption-span=2]|B513/B10{a}//B464{b}');
    });

    it('says which caption is not drawn, and why', () => {
      const report = new BlissSVGBuilder('[caption-span=2]|B513/B10{a}//B464{b}').warnings
        .find((warning) => warning.code === 'MULTIPLE_CAPTIONS');
      expect(report.message).toBe('Caption option (caption=a) kept and not drawn: counted over 2 words, it reaches a word that has a caption of its own, and one word takes one caption.');
    });

    it('reports nothing where the count stops before the next captioned word', () => {
      expect(lineReports(new BlissSVGBuilder('[caption-span=2]|B313{a}//B291//B513{c}'))).toEqual([]);
    });

    it('counts from a word that is not the first of the line', () => {
      // pins the count as a number: read as the text it is stored as, the
      // reach of a later word ran on to the end of the line
      expect(lineReports(new BlissSVGBuilder('B513//[caption-span=2]|B313{a}//B291//B464{d}'))).toEqual([]);
    });

    it('reports a counted caption once, however many captioned words it reaches', () => {
      expect(lineReports(new BlissSVGBuilder('[caption-span=3]|B313{a}//B291{b}//B513{c}')))
        .toEqual([['MULTIPLE_CAPTIONS', 'caption=a']]);
    });

    it('reports each counted caption that reaches one', () => {
      expect(lineReports(new BlissSVGBuilder('[caption-span=2]|B313{a}//[caption-span=2]|B291{b}//B513{c}')))
        .toEqual([['MULTIPLE_CAPTIONS', 'caption=a'], ['MULTIPLE_CAPTIONS', 'caption=b']]);
    });

    it('reports a count that runs past the last word as well', () => {
      expect(lineReports(new BlissSVGBuilder('[caption-span=5]|B313{a}//B291{b}')))
        .toEqual([['OUT_OF_RANGE_CAPTION_SPAN', 'caption-span=5'], ['MULTIPLE_CAPTIONS', 'caption=a']]);
    });

    it('does not take a caption kept on a word that holds no character for that word\'s own', () => {
      expect(lineReports(new BlissSVGBuilder('[caption-span=2]|B313{a}//{hi}'))).toEqual([]);
    });
  });

  describe('when two captioned words stand with no space between them', () => {
    it('reports MULTIPLE_CAPTIONS for the later one, which a save leaves out', () => {
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { caption: 'a' }), wordOf('B291', { caption: 'b' })] });
      expect(lineReports(builder)).toEqual([['MULTIPLE_CAPTIONS', 'caption=b']]);
      expect(builder.toString()).toBe('B313/B291{a}');
    });

    it('says what a save does with it', () => {
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { caption: 'a' }), wordOf('B291', { caption: 'b' })] });
      expect(builder.warnings.find((warning) => warning.code === 'MULTIPLE_CAPTIONS').message)
        .toBe('One word takes one caption, so a save leaves out "caption=b": its word stands with no space after a word that has a caption, and a save writes the two as one word.');
    });

    it('reports every later caption of the run', () => {
      const builder = new BlissSVGBuilder({
        groups: [wordOf('B313', { caption: 'a' }), wordOf('B291', { caption: 'b' }), wordOf('B513', { caption: 'c' })],
      });
      expect(lineReports(builder)).toEqual([['MULTIPLE_CAPTIONS', 'caption=b'], ['MULTIPLE_CAPTIONS', 'caption=c']]);
    });

    it('reports nothing where only one of them has a caption', () => {
      const first = new BlissSVGBuilder({ groups: [wordOf('B313', { caption: 'a' }), wordOf('B291')] });
      const later = new BlissSVGBuilder({ groups: [wordOf('B313'), wordOf('B291', { caption: 'b' })] });
      expect([first.warnings, later.warnings]).toEqual([[], []]);
    });

    it('leaves a later caption that is refused where it is judged to its own report', () => {
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { caption: 'a' }), wordOf('B291', { caption: true })] });
      expect(codes(builder)).toEqual(['INVALID_OPTION_VALUE']);
    });

    it('reports nothing where a space stands between them', () => {
      expect(lineReports(new BlissSVGBuilder('B313{a}//B291{b}'))).toEqual([]);
    });

    it('starts again after a space', () => {
      const builder = new BlissSVGBuilder({
        groups: [wordOf('B313', { caption: 'a' }), wordOf('TSP'), wordOf('B291', { caption: 'b' }), wordOf('B513', { caption: 'c' })],
      });
      expect(lineReports(builder)).toEqual([['MULTIPLE_CAPTIONS', 'caption=c']]);
    });
  });

  describe('when a caption is set on a space', () => {
    it('drops it as any option on a space is dropped, and reports it in those words', () => {
      const builder = new BlissSVGBuilder('B313//B291');
      builder.element(1).setOptions({ caption: 'x' });
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([['MISPLACED_SPACE_DECORATION', '[caption=x]']]);
      expect(builder.toString()).toBe('B313//B291');
    });
  });
});
