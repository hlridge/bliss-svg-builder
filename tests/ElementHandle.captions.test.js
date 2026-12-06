import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins what a program's calls do with a caption: the option setters on a
 * word, the calls that split and merge words, and a caption block in a code
 * handed to a method that adds or replaces a word, a character or a part.
 *
 * Covers:
 * - `setOptions`, `removeOptions` and `clearOptions` with a caption on a word,
 *   and a caption set on a character or a part (kept and reported).
 * - `splitAt`: the caption and everything written for it (its count, its
 *   place, its size and its color) stay with the first half.
 * - `mergeWithNext`: the first word's caption wins and the second's is
 *   reported; a caption only the second word has is kept, with everything
 *   written for it.
 * - The builder's `merge()`: word captions travel in with their words.
 * - A code that writes a whole word (`addGroup`, `insertGroup`,
 *   `replaceGroup`): its block is that word's caption.
 * - A code that names one character or one part: its block is kept on that
 *   element as its caption option, and reported there.
 * - An inline text handed to the character methods.
 *
 * Does NOT cover:
 * - Which spelling a save writes a caption in, see
 *   `BlissSVGBuilder.caption-saves.test.js`.
 * - The reports that need the whole line, see
 *   `BlissSVGBuilder.caption-storage.test.js`.
 * - How a string's own caption blocks are read, see
 *   `BlissParser.captions.test.js`.
 */

const captionReports = (builder) => builder.warnings
  .filter((warning) => warning.code.includes('CAPTION'))
  .map((warning) => [warning.code, warning.source]);
const wordOptions = (builder) => builder.toJSON().groups.map((group) => group.options);

// The five options that place and style a caption, each with a value it takes.
const PLACEMENT_OPTIONS = [
  ['caption-position', 'top'],
  ['caption-offset', '-2'],
  ['caption-fallback', 'stay'],
  ['caption-size', '4'],
  ['caption-color', 'red'],
];

const CHARACTER_METHODS = [
  ['group(0).addGlyph', (builder, code) => builder.group(0).addGlyph(code), 'B313/[caption=yo]B291'],
  ['group(0).insertGlyph(0, ...)', (builder, code) => builder.group(0).insertGlyph(0, code), '[caption=yo]B291/B313'],
  ['group(0).replaceGlyph(0, ...)', (builder, code) => builder.group(0).replaceGlyph(0, code), '[caption=yo]B291'],
  ['glyph(0).replace', (builder, code) => builder.glyph(0).replace(code), '[caption=yo]B291'],
  ['builder.addGlyph', (builder, code) => builder.addGlyph(code), 'B313/[caption=yo]B291'],
];

const PART_METHODS = [
  ['glyph(0).addPart', (builder, code) => builder.glyph(0).addPart(code), 'B313;[caption=yo]>C8'],
  ['glyph(0).insertPart(0, ...)', (builder, code) => builder.glyph(0).insertPart(0, code), '[caption=yo]>C8;B313'],
  ['glyph(0).replacePart(0, ...)', (builder, code) => builder.glyph(0).replacePart(0, code), '[caption=yo]>C8'],
  ['part(0).replace', (builder, code) => builder.glyph(0).part(0).replace(code), '[caption=yo]>C8'],
  ['group(0).addPart', (builder, code) => builder.group(0).addPart(code), 'B313;[caption=yo]>C8'],
  ['builder.addPart', (builder, code) => builder.addPart(code), 'B313;[caption=yo]>C8'],
];

describe('ElementHandle captions', () => {
  describe('when a caption is set on a word', () => {
    it('stores what the block spelling stores, and saves as it', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.group(0).setOptions({ caption: 'hi' });
      expect(builder.toJSON()).toEqual(new BlissSVGBuilder('B313{hi}').toJSON());
      expect([builder.toString(), builder.toString({ preserve: true })]).toEqual(['B313{hi}', 'B313{hi}']);
      expect(builder.warnings).toEqual([]);
    });

    it('removes the caption alone and leaves the word\'s other options', () => {
      const builder = new BlissSVGBuilder('[color=red;caption-span=2]|B313{hi}//B291');
      builder.group(0).removeOptions('caption');
      expect(builder.toString()).toBe('[color=red;caption-span=2]|B313//B291');
    });

    it.each([['captionSpan'], ['caption-span']])('removes the count under the name %s', (name) => {
      const builder = new BlissSVGBuilder('[caption-span=2]|B313{hi}//B291');
      builder.group(0).removeOptions(name);
      expect(builder.toString()).toBe('B313{hi}//B291');
    });

    it('removes the caption and its count when the word\'s options are cleared', () => {
      const builder = new BlissSVGBuilder('[color=red;caption-span=2]|B313{hi}//B291');
      builder.group(0).clearOptions();
      expect(builder.toString()).toBe('B313//B291');
      expect(wordOptions(builder)[0]).toBeUndefined();
    });
  });

  describe('when a caption is set below a word', () => {
    it('keeps it on the character and reports it', () => {
      const builder = new BlissSVGBuilder('B313/B291');
      builder.glyph(0).setOptions({ caption: 'x' });
      expect(builder.toString()).toBe('[caption=x]B313/B291');
      expect(captionReports(builder)).toEqual([['MISPLACED_CAPTION', 'caption=x']]);
    });

    it('keeps it on the part and reports it', () => {
      const builder = new BlissSVGBuilder('B313;B81');
      builder.glyph(0).part(1).setOptions({ caption: 'x' });
      expect(builder.toString()).toBe('B313;[caption=x]>B81');
      expect(captionReports(builder)).toEqual([['MISPLACED_CAPTION', 'caption=x']]);
    });
  });

  describe('when a captioned word is split', () => {
    it('leaves the caption and its count with the first half, and copies the other options', () => {
      const builder = new BlissSVGBuilder('[color=red;caption-span=2]|B313/B291{hi}//B513');
      builder.group(0).splitAt(1);
      expect(builder.toString()).toBe('[color=red;caption-span=2]|B313{hi}//[color=red]|B291//B513');
    });

    it('gives the second half no options where the caption was all the word had', () => {
      const builder = new BlissSVGBuilder('[caption-span=2]|B313/B291{hi}');
      builder.group(0).splitAt(1);
      expect(builder.toString()).toBe('[caption-span=2]|B313{hi}//B291');
      expect(wordOptions(builder)).toEqual([{ captionSpan: '2', caption: 'hi' }, undefined, undefined]);
    });

    it('leaves a count on the first half where the word has no caption', () => {
      const builder = new BlissSVGBuilder('[caption-span=2]|B313/B291');
      builder.group(0).splitAt(1);
      expect(builder.toString()).toBe('[caption-span=2]|B313//B291');
    });

    it('copies an options bag that holds nothing, as it copies any other', () => {
      const builder = new BlissSVGBuilder({ groups: [{ options: {}, glyphs: [{ parts: [{ codeName: 'B313' }] }, { parts: [{ codeName: 'B291' }] }] }] });
      builder.group(0).splitAt(1);
      expect(wordOptions(builder)).toEqual([{}, undefined, {}]);
    });

    it.each(PLACEMENT_OPTIONS)('leaves %s with the first half, where the caption stays', (key, value) => {
      const builder = new BlissSVGBuilder(`[color=red;${key}=${value}]|B313/B291{hi}`);
      builder.group(0).splitAt(1);
      expect(builder.toString()).toBe(`[color=red;${key}=${value}]|B313{hi}//[color=red]|B291`);
    });

    it.each(PLACEMENT_OPTIONS)('leaves %s on the first half where the word has no caption', (key, value) => {
      const builder = new BlissSVGBuilder(`[${key}=${value}]|B313/B291`);
      builder.group(0).splitAt(1);
      expect(builder.toString()).toBe(`[${key}=${value}]|B313//B291`);
      expect(wordOptions(builder)[2]).toBeUndefined();
    });

    it('reports nothing for the split', () => {
      const builder = new BlissSVGBuilder({ groups: [{ options: { caption: 'hi' }, glyphs: [{ parts: [{ codeName: 'B313' }] }, { parts: [{ codeName: 'B291' }] }] }] });
      builder.group(0).splitAt(1);
      expect(builder.warnings).toEqual([]);
    });
  });

  describe('when two words are merged', () => {
    it('keeps the first word\'s caption and reports the second\'s', () => {
      const builder = new BlissSVGBuilder('B313{a}//B291{b}');
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe('B313/B291{a}');
      expect(captionReports(builder)).toEqual([['MULTIPLE_CAPTIONS', 'caption=b']]);
      expect(builder.warnings.find((warning) => warning.code === 'MULTIPLE_CAPTIONS').message)
        .toBe('mergeWithNext() left out the absorbed word\'s caption (caption=b). One word takes one caption, and the merged word keeps the first word\'s.');
    });

    it('keeps the first word\'s count with its caption', () => {
      const builder = new BlissSVGBuilder('[caption-span=3]|B313{a}//[caption-span=2]|B291{b}//B513');
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe('[caption-span=3]|B313/B291{a}//B513');
    });

    it('gives the merged word a caption only the second word has, without a report', () => {
      const builder = new BlissSVGBuilder('[color=red]|B313//[color=blue;caption-span=2]|B291{b}//B513');
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe('[color=red;caption-span=2]|B313/B291{b}//B513');
      expect(captionReports(builder)).toEqual([]);
    });

    it('takes the count from the word the caption comes from', () => {
      const builder = new BlissSVGBuilder('[caption-span=3]|B313//B291{b}//B513');
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe('B313/B291{b}//B513');
    });

    it.each(PLACEMENT_OPTIONS)('takes %s from the word the caption comes from', (key, value) => {
      const builder = new BlissSVGBuilder(`[color=red]|B313//[color=blue;${key}=${value}]|B291{b}`);
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe(`[color=red;${key}=${value}]|B313/B291{b}`);
      expect(captionReports(builder)).toEqual([]);
    });

    it.each(PLACEMENT_OPTIONS)('does not keep the first word\'s %s for a caption the second word gives',(key, value) => {
      // note: what a word writes for a caption is for the caption written on
      // it, so it does not style a caption that arrives from another word
      const builder = new BlissSVGBuilder(`[color=red;${key}=${value}]|B313//B291{b}`);
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe('[color=red]|B313/B291{b}');
    });

    it.each(PLACEMENT_OPTIONS)('keeps the first word\'s %s with its caption, and leaves the second word\'s out',(key, value) => {
      const other = { top: 'bottom', '-2': '3', stay: 'push', 4: '6', red: 'blue' }[value];
      const builder = new BlissSVGBuilder(`[${key}=${value}]|B313{a}//[${key}=${other}]|B291{b}`);
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe(`[${key}=${value}]|B313/B291{a}`);
      expect(captionReports(builder)).toEqual([['MULTIPLE_CAPTIONS', 'caption=b']]);
    });

    it.each(PLACEMENT_OPTIONS)('keeps the first word\'s %s where neither word has a caption',(key, value) => {
      const builder = new BlissSVGBuilder(`[${key}=${value}]|B313//B291`);
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe(`[${key}=${value}]|B313/B291`);
    });

    it('moves every caption key together, in one order', () => {
      const builder = new BlissSVGBuilder('[caption-size=3;caption-color=red]|B313//[caption-color=blue;caption-position=top;caption-span=2]|B291{b}//B513');
      builder.group(0).mergeWithNext();
      expect(wordOptions(builder)[0]).toEqual({ caption: 'b', captionSpan: '2', captionPosition: 'top', captionColor: 'blue' });
      expect(Object.keys(wordOptions(builder)[0])).toEqual(['caption', 'captionSpan', 'captionPosition', 'captionColor']);
    });

    it('keeps a caption only the first word has, without a report', () => {
      const builder = new BlissSVGBuilder('B313{a}//B291');
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe('B313/B291{a}');
      expect(captionReports(builder)).toEqual([]);
    });

    it('gives the merged word no options where neither word has any', () => {
      const builder = new BlissSVGBuilder('B313//B291');
      builder.group(0).mergeWithNext();
      expect(wordOptions(builder)).toEqual([undefined]);
    });

    it('reads the merged word back from its save as it stands', () => {
      const builder = new BlissSVGBuilder('[color=red]|B313//[caption-span=2]|B291{b}//B513');
      builder.group(0).mergeWithNext();
      expect(new BlissSVGBuilder(builder.toString()).toJSON()).toEqual(builder.toJSON());
    });
  });

  describe('when another builder is merged in', () => {
    it('brings each word\'s caption and count in with the word', () => {
      const builder = new BlissSVGBuilder('B313{a}');
      builder.merge(new BlissSVGBuilder('[caption-span=2]|B291{b}//B513'));
      expect(builder.toString()).toBe('B313{a}//[caption-span=2]|B291{b}//B513');
    });
  });

  describe('when a code that writes a whole word is handed over', () => {
    it.each([
      ['replaceGroup(0, ...)', (builder, code) => builder.replaceGroup(0, code), 'B291{yo}'],
      ['addGroup', (builder, code) => builder.addGroup(code), 'B313//B291{yo}'],
      ['insertGroup(0, ...)', (builder, code) => builder.insertGroup(0, code), 'B291{yo}//B313'],
    ])('%s reads the block as that word\'s caption', (label, invoke, saved) => {
      const builder = new BlissSVGBuilder('B313');
      invoke(builder, 'B291{yo}');
      expect(builder.toString()).toBe(saved);
      expect(captionReports(builder)).toEqual([]);
    });
  });

  describe('when a code that names one character ends in a caption block', () => {
    it.each(CHARACTER_METHODS)('%s keeps the block on the character as its caption option, and reports it', (label, invoke, saved) => {
      const builder = new BlissSVGBuilder('B313');
      invoke(builder, 'B291{yo}');
      expect(builder.toString()).toBe(saved);
      expect(captionReports(builder)).toEqual([['MISPLACED_CAPTION', 'caption=yo']]);
      expect(wordOptions(builder)).toEqual([undefined]);
    });

    it('keeps a caption the character\'s own bracket writes over the block', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.group(0).addGlyph('[caption=a]B291{b}');
      expect(builder.toString()).toBe('B313/[caption=a]B291');
      expect(captionReports(builder)).toEqual([['MISPLACED_CAPTION', 'caption=a'], ['MULTIPLE_CAPTIONS', '{b}']]);
    });

    it('keeps the character\'s other options beside the caption', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.group(0).addGlyph('[color=red]B291{yo}');
      expect(builder.toString()).toBe('B313/[color=red;caption=yo]B291');
    });

    it('reports nothing for a code it refuses', () => {
      const builder = new BlissSVGBuilder('B313');
      expect(() => builder.group(0).addGlyph('B291{yo}/B513')).toThrow('Expected a single glyph');
      expect(() => builder.group(0).addGlyph('[color=red]|B291{yo}')).toThrow('carries word-level options');
      expect(builder.warnings).toEqual([]);
      expect(builder.toString()).toBe('B313');
    });
  });

  describe('when a code that names one part ends in a caption block', () => {
    it.each(PART_METHODS)('%s keeps the block on the part as its caption option, and reports it', (label, invoke, saved) => {
      const builder = new BlissSVGBuilder('B313');
      invoke(builder, 'C8{yo}');
      expect(builder.toString()).toBe(saved);
      expect(captionReports(builder)).toEqual([['MISPLACED_CAPTION', 'caption=yo']]);
      expect(wordOptions(builder)).toEqual([undefined]);
    });

    it('keeps a caption the part\'s own bracket writes over the block', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.glyph(0).addPart('[caption=a]>B81{b}');
      expect(builder.toString()).toBe('B313;[caption=a]>B81');
      expect(captionReports(builder)).toEqual([['MISPLACED_CAPTION', 'caption=a'], ['MULTIPLE_CAPTIONS', '{b}']]);
    });

    it('reports nothing for a code it refuses', () => {
      const builder = new BlissSVGBuilder('B313');
      expect(() => builder.glyph(0).addPart('[color=red]|B81{yo}')).toThrow('carries word-level options');
      expect(builder.warnings).toEqual([]);
    });
  });

  describe('when an inline text is handed to a character method', () => {
    // note: a text of several letters is one character for each letter, so it is no
    // single character to add, as XKarl is none
    it('refuses a text of several letters, which is a character for each letter', () => {
      const builder = new BlissSVGBuilder('B513');
      expect(() => builder.group(0).addGlyph('!Karl!'))
        .toThrow('Expected a single glyph, but code "!Karl!" produced 4 glyphs');
      expect(builder.toString()).toBe('B513');
      expect(builder.warnings).toEqual([]);
    });

    it('refuses such a text with a block written after it, and adds nothing', () => {
      const builder = new BlissSVGBuilder('B513');
      expect(() => builder.group(0).addGlyph('!Karl!{name}'))
        .toThrow('Expected a single glyph, but code "!Karl!{name}" produced 4 glyphs');
      expect(builder.toString()).toBe('B513');
      expect(captionReports(builder)).toEqual([]);
    });

    it('refuses a character handed over as an object, as it refuses any', () => {
      const builder = new BlissSVGBuilder('B513');
      expect(() => builder.group(0).addGlyph({ parts: [{ text: 'a!/b' }] })).toThrow('addGlyph() requires a DSL code string');
      expect(builder.toString()).toBe('B513');
    });
  });
});
