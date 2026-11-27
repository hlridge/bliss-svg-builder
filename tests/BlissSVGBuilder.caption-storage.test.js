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
 * - The values `caption-span` takes (a whole number, 1 or more) and the bare
 *   `[caption]`, each refused in the words a bad value of its kind gets and
 *   kept in the saves like any readable value.
 * - `MISPLACED_CAPTION` for either key on a character or a part, and for
 *   `caption-span` on the whole picture: kept, saved, reported on every build.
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
      expect(svg).not.toContain('caption');
      expect(svg).toBe(new BlissSVGBuilder('B313//B291').svgCode);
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
      expect(builder.svgCode).not.toContain('caption');
    });

    it('does not hand it down to the words', () => {
      const builder = new BlissSVGBuilder('[caption=Hello]||B313//B291');
      expect(builder.toJSON().groups.every((group) => group.options === undefined)).toBe(true);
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
  });
});
