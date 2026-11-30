import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import {
  CAPTION_OPTION_KEYS, KNOWN_OPTION_KEYS, GLOBAL_ONLY_OPTION_KEYS,
  CAPTION_DEFAULT_SIZE, CAPTION_DISTANCE, CAPTION_FLIP_OFFSET, CAPTION_PUSH_TARGET,
  CAPTION_ROW_ABOVE, CAPTION_ROW_BELOW, TEXT_EM_SIZE, TEXT_BOX_TOP,
} from '../src/lib/bliss-constants.js';

/**
 * Pins the five options that place and style a caption: `caption-position`,
 * `caption-fallback`, `caption-offset`, `caption-size` and `caption-color`.
 * Each is an option of the library's own, at home on the whole picture and on
 * a word, stored where it was written, saved back there, and judged by the
 * gate of its kind. None of them draws anything yet.
 *
 * Covers:
 * - Each key for the whole picture and on a word: stored under its name, saved
 *   in the bracket spelling in both saves, no report, no attribute.
 * - Each key on a character or a part: kept, saved, `MISPLACED_CAPTION`.
 * - The values each takes: the two words of a keyword key (any other word is
 *   reported and kept in both saves), a finite number for the offset, a number
 *   above 0 for the size, any text for the color.
 * - The list of every caption key, which is what a split and a merge move.
 * - The constants the release gates read.
 *
 * Does NOT cover:
 * - `caption` and `caption-span` themselves, see
 *   `BlissSVGBuilder.caption-storage.test.js`.
 * - A caption key in a definition's defaults, see
 *   `BlissSVGBuilder.definition-caption-defaults.test.js`.
 * - What a split and a merge do with the keys, see
 *   `ElementHandle.captions.test.js`.
 * - The six ways a number reaches a gated key, see
 *   `BlissSVGBuilder.option-value-matrix.test.js`.
 * - Drawing: no caption is drawn yet, so no value here moves the picture.
 */

// One good value per key, as a bracket writes it.
const PLACEMENT_KEYS = [
  ['caption-position', 'captionPosition', 'top'],
  ['caption-fallback', 'captionFallback', 'stay'],
  ['caption-offset', 'captionOffset', '-1.5'],
  ['caption-size', 'captionSize', '4'],
  ['caption-color', 'captionColor', 'red'],
];

const reports = (builder) => builder.warnings.map((warning) => [warning.code, warning.source]);
const bothSaves = (builder) => [builder.toString(), builder.toString({ preserve: true })];
const PLAIN = new BlissSVGBuilder('B313').svgCode;

describe('BlissSVGBuilder caption options', () => {
  describe('when one is written for the whole picture', () => {
    it.each(PLACEMENT_KEYS)('keeps %s in the picture\'s options and saves it there', (kebab, camel, value) => {
      const input = `[${kebab}=${value}]||B313`;
      const builder = new BlissSVGBuilder(input);
      expect(builder.toJSON().options).toEqual({ [camel]: value });
      expect(bothSaves(builder)).toEqual([input, input]);
      expect(builder.warnings).toEqual([]);
    });

    it.each(PLACEMENT_KEYS)('never writes %s into the picture', (kebab, _camel, value) => {
      expect(new BlissSVGBuilder(`[${kebab}=${value}]||B313`).svgCode).toBe(PLAIN);
    });

    it.each(PLACEMENT_KEYS)('does not hand %s down to the words', (kebab, _camel, value) => {
      const json = new BlissSVGBuilder(`[${kebab}=${value}]||B313//B291`).toJSON();
      expect(json.groups.every((group) => group.options === undefined)).toBe(true);
    });

    it.each(PLACEMENT_KEYS)('reads %s from the options argument in the spelling a program writes', (kebab, camel, value) => {
      const builder = new BlissSVGBuilder('B313', { [camel]: value });
      expect(builder.toString()).toBe(`[${kebab}=${value}]||B313`);
      expect(builder.warnings).toEqual([]);
    });
  });

  describe('when one is written on a word', () => {
    it.each(PLACEMENT_KEYS)('keeps %s in the word\'s options and saves it there', (kebab, camel, value) => {
      const input = `[${kebab}=${value}]|B313`;
      const builder = new BlissSVGBuilder(input);
      expect(builder.toJSON().groups[0].options).toEqual({ [camel]: value });
      expect(builder.toJSON().options).toEqual({});
      expect(bothSaves(builder)).toEqual([input, input]);
      expect(builder.warnings).toEqual([]);
    });

    it.each(PLACEMENT_KEYS)('never writes %s into the picture', (kebab, _camel, value) => {
      expect(new BlissSVGBuilder(`[${kebab}=${value}]|B313`).svgCode).toBe(PLAIN);
    });

    it.each(PLACEMENT_KEYS)('does not hand %s down to the characters or the parts', (kebab, _camel, value) => {
      const [word] = new BlissSVGBuilder(`[${kebab}=${value}]|B313;B81`).toJSON().groups;
      const below = word.glyphs.flatMap((glyph) => [glyph, ...glyph.parts]);
      expect(below.map((element) => element.options)).toEqual([undefined, undefined, undefined]);
    });

    it.each(PLACEMENT_KEYS)('saves %s in the bracket beside the word\'s caption block', (kebab, _camel, value) => {
      const builder = new BlissSVGBuilder(`[caption=hi;${kebab}=${value}]|B313`);
      expect(bothSaves(builder)).toEqual([`[${kebab}=${value}]|B313{hi}`, `[${kebab}=${value}]|B313{hi}`]);
      expect(builder.warnings).toEqual([]);
    });

    it.each(PLACEMENT_KEYS)('saves %s set from a program in the bracket spelling', (kebab, camel, value) => {
      const builder = new BlissSVGBuilder('B313');
      builder.group(0).setOptions({ [camel]: value });
      expect(builder.toString()).toBe(`[${kebab}=${value}]|B313`);
      expect(builder.warnings).toEqual([]);
    });

    it.each(PLACEMENT_KEYS)('removes %s under the name a program writes', (kebab, camel, value) => {
      const builder = new BlissSVGBuilder(`[${kebab}=${value}]|B313`);
      builder.group(0).removeOptions(camel);
      expect(builder.toString()).toBe('B313');
    });
  });

  describe('when one is written on a character or a part', () => {
    it.each(PLACEMENT_KEYS)('keeps %s on the character and reports it', (kebab, _camel, value) => {
      const input = `[${kebab}=${value}]B313/B291`;
      const builder = new BlissSVGBuilder(input);
      expect(reports(builder)).toEqual([['MISPLACED_CAPTION', `${kebab}=${value}`]]);
      expect(bothSaves(builder)).toEqual([input, input]);
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B313/B291').svgCode);
    });

    it.each(PLACEMENT_KEYS)('keeps %s on the part and reports it', (kebab, _camel, value) => {
      const input = `B313;[${kebab}=${value}]>B81`;
      const builder = new BlissSVGBuilder(input);
      expect(reports(builder)).toEqual([['MISPLACED_CAPTION', `${kebab}=${value}`]]);
      expect(bothSaves(builder)).toEqual([input, input]);
    });

    it('says where the key is at home', () => {
      const [character] = new BlissSVGBuilder('[caption-size=4]B313').warnings;
      expect(character.message).toBe('Caption option (caption-size=4) kept and not acted on at character level: it is for a caption, and a caption belongs to a word, or to the whole picture.');
      const [part] = new BlissSVGBuilder('B313;[caption-position=top]>B81').warnings;
      expect(part.message).toBe('Caption option (caption-position=top) kept and not acted on at part level: it is for a caption, and a caption belongs to a word, or to the whole picture.');
    });

    it.each([
      ['caption-position', 'left', 'INVALID_OPTION_VALUE'],
      ['caption-fallback', 'sideways', 'INVALID_OPTION_VALUE'],
      ['caption-offset', 'abc', 'INVALID_OPTION_VALUE'],
      ['caption-size', '0', 'OUT_OF_RANGE_OPTION_VALUE'],
    ])('leaves a %s its own judge refuses (%s) to that refusal alone', (kebab, value, code) => {
      // note: the place is not what is wrong with a value that would not be
      // used at its home either, so it is reported once, for its value
      expect(reports(new BlissSVGBuilder(`[${kebab}=${value}]B313`))).toEqual([[code, `${kebab}=${value}`]]);
    });

    it('reports a caption key set on a character from a program', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.glyph(0).setOptions({ captionColor: 'red' });
      expect(reports(builder)).toEqual([['MISPLACED_CAPTION', 'caption-color=red']]);
      expect(builder.toString()).toBe('[caption-color=red]B313');
    });
  });

  describe('when a keyword key is given a word', () => {
    it.each([
      ['caption-position', 'bottom'], ['caption-position', 'top'],
      ['caption-fallback', 'push'], ['caption-fallback', 'stay'],
      ['caption-fallback', 'flip-push'], ['caption-fallback', 'flip-stay'],
    ])('honours %s=%s for the whole picture and on a word', (kebab, word) => {
      expect(new BlissSVGBuilder(`[${kebab}=${word}]||B313`).warnings).toEqual([]);
      expect(new BlissSVGBuilder(`[${kebab}=${word}]|B313`).warnings).toEqual([]);
    });

    it.each(['flip-push', 'flip-stay'])('keeps caption-fallback=%s in both saves, at either level', (word) => {
      for (const bar of ['||', '|']) {
        const input = `[caption-fallback=${word}]${bar}B313`;
        expect(bothSaves(new BlissSVGBuilder(input))).toEqual([input, input]);
      }
    });

    it('reports a flip backup written on a character for its place, not for its value', () => {
      expect(reports(new BlissSVGBuilder('[caption-fallback=flip-push]B313'))).toEqual([['MISPLACED_CAPTION', 'caption-fallback=flip-push']]);
    });

    it.each([
      ['caption-position', 'left'], ['caption-position', 'TOP'], ['caption-position', 'push'],
      ['caption-fallback', 'flip'], ['caption-fallback', 'FLIP-PUSH'], ['caption-fallback', 'top'],
    ])('reports %s=%s and keeps it in both saves, at either level', (kebab, word) => {
      // pins that a word outside the list stays in the saves: one added to the
      // list later starts working on a stored composition the day it is added
      for (const bar of ['||', '|']) {
        const input = `[${kebab}=${word}]${bar}B313`;
        const builder = new BlissSVGBuilder(input);
        expect(reports(builder)).toEqual([['INVALID_OPTION_VALUE', `${kebab}=${word}`]]);
        expect(bothSaves(builder)).toEqual([input, input]);
        expect(builder.svgCode).toBe(PLAIN);
      }
    });

    it('names the words the key takes', () => {
      const [fallback] = new BlissSVGBuilder('[caption-fallback=flip]||B313').warnings;
      expect(fallback.message).toBe('"caption-fallback" takes push, stay, flip-push or flip-stay, and "flip" is none of them, so it was ignored: the option keeps the value it would have had without it.');
      const [position] = new BlissSVGBuilder('[caption-position=left]|B313').warnings;
      expect(position.message).toBe('"caption-position" takes bottom or top, and "left" is neither, so it was ignored: the option keeps the value it would have had without it.');
    });

    it.each([['caption-position', 'bottom or top'], ['caption-fallback', 'push, stay, flip-push or flip-stay']])(
      'refuses a bare %s as written without a word',
      (kebab, words) => {
        const builder = new BlissSVGBuilder(`[${kebab}]||B313`);
        expect(reports(builder)).toEqual([['INVALID_OPTION_VALUE', kebab]]);
        expect(builder.warnings[0].message).toContain(`"${kebab}" takes ${words} and was written without one`);
        expect(builder.toString()).toBe(`[${kebab}]||B313`);
      },
    );
  });

  describe('when caption-offset is given a value', () => {
    it.each([['0'], ['-2'], ['1.5'], [' 3 '], ['1e3']])('honours %j, negative or not', (value) => {
      expect(new BlissSVGBuilder(`[caption-offset=${value}]||B313`).warnings).toEqual([]);
      expect(new BlissSVGBuilder(`[caption-offset=${value}]|B313`).warnings).toEqual([]);
    });

    it.each([
      ['abc', 'INVALID_OPTION_VALUE'],
      ['', 'INVALID_OPTION_VALUE'],
      ['Infinity', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['-Infinity', 'OUT_OF_RANGE_OPTION_VALUE'],
    ])('refuses %j with %s and keeps it in the save, at either level', (value, code) => {
      for (const bar of ['||', '|']) {
        const input = `[caption-offset=${value}]${bar}B313`;
        const builder = new BlissSVGBuilder(input);
        expect(reports(builder)).toEqual([[code, `caption-offset=${value}`]]);
        expect(builder.toString()).toBe(input);
      }
    });

    it('names the offset as what keeps its value', () => {
      const [refused] = new BlissSVGBuilder('[caption-offset=abc]||B313').warnings;
      expect(refused.message).toBe('"caption-offset" needs a number and "abc" is not one, so it was ignored: the caption offset keeps the value it would have had without it.');
    });
  });

  describe('when caption-size is given a value', () => {
    it.each([['3.4'], ['0.1'], ['40'], [' 5 '], ['1e-3']])('honours %j, a number above 0', (value) => {
      expect(new BlissSVGBuilder(`[caption-size=${value}]||B313`).warnings).toEqual([]);
      expect(new BlissSVGBuilder(`[caption-size=${value}]|B313`).warnings).toEqual([]);
    });

    it.each([
      ['0', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['-0', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['-1', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['Infinity', 'OUT_OF_RANGE_OPTION_VALUE'],
      ['abc', 'INVALID_OPTION_VALUE'],
      ['', 'INVALID_OPTION_VALUE'],
    ])('refuses %j with %s and keeps it in the save, at either level', (value, code) => {
      for (const bar of ['||', '|']) {
        const input = `[caption-size=${value}]${bar}B313`;
        const builder = new BlissSVGBuilder(input);
        expect(reports(builder)).toEqual([[code, `caption-size=${value}`]]);
        expect(builder.toString()).toBe(input);
      }
    });

    it('says what a size must be', () => {
      // pins the boundary at 0 itself: a length is refused below 0, a size at it
      const [zero] = new BlissSVGBuilder('[caption-size=0]||B313').warnings;
      expect(zero.message).toBe('"caption-size" cannot be 0, because a caption size is a number above 0, so it was ignored: the caption size keeps the value it would have had without it.');
      const [negative] = new BlissSVGBuilder('[caption-size=-1]||B313').warnings;
      expect(negative.message).toContain('cannot be -1, because a caption size is a number above 0');
    });

    it('refuses an endless size as a number the format cannot carry', () => {
      const [endless] = new BlissSVGBuilder('[caption-size=Infinity]||B313').warnings;
      expect(endless.message).toContain('cannot be Infinity, which is not a length the SVG format can carry');
    });
  });

  describe('when caption-color is given a value', () => {
    it.each([['red'], ['#ff0000'], ['currentColor'], ['no such color']])('honours the text %j', (value) => {
      expect(new BlissSVGBuilder(`[caption-color=${value}]||B313`).warnings).toEqual([]);
      expect(new BlissSVGBuilder(`[caption-color=${value}]|B313`).warnings).toEqual([]);
    });

    it('asks a bare caption-color for a color, and keeps it in the save', () => {
      for (const bar of ['||', '|']) {
        const builder = new BlissSVGBuilder(`[caption-color]${bar}B313`);
        expect(reports(builder)).toEqual([['INVALID_OPTION_VALUE', 'caption-color']]);
        expect(builder.warnings[0].message).toBe('"caption-color" needs a color and was written without one, so it was ignored: the option keeps the value it would have had without it.');
        expect(builder.toString()).toBe(`[caption-color]${bar}B313`);
      }
    });

    it('does not let a value with no text form in', () => {
      const builder = new BlissSVGBuilder('B313', { captionColor: null });
      expect(reports(builder)).toEqual([['INVALID_OPTION_VALUE', 'caption-color=null']]);
      expect(builder.toString()).toBe('B313');
    });

    it('does not paint the symbol, which is what color does', () => {
      expect(new BlissSVGBuilder('[caption-color=red]||B313').svgCode).not.toContain('red');
      expect(new BlissSVGBuilder('[color=red]||B313').svgCode).toContain('red');
    });
  });

  describe('when the list of caption keys is read', () => {
    it('holds every caption key, the caption and its count first', () => {
      expect(CAPTION_OPTION_KEYS).toEqual([
        'caption', 'caption-span',
        'caption-position', 'caption-offset', 'caption-fallback', 'caption-size', 'caption-color',
      ]);
    });

    it('holds exactly the library\'s own options whose name starts with caption', () => {
      // pins the list against the vocabulary: a caption key added later and
      // left out of the list would be copied to both halves of a split word
      expect([...KNOWN_OPTION_KEYS].filter((key) => key.startsWith('caption')).sort())
        .toEqual([...CAPTION_OPTION_KEYS].sort());
    });

    it('holds no key that acts for the whole picture only', () => {
      expect(CAPTION_OPTION_KEYS.filter((key) => GLOBAL_ONLY_OPTION_KEYS.has(key))).toEqual([]);
    });

    it.each(CAPTION_OPTION_KEYS.map((key) => [key]))('is matched by a report for %s written on a character', (key) => {
      // pins the list against the builder's own table of where each key is at
      // home: the two are written in two files and must name the same keys
      const value = { 'caption-position': 'top', 'caption-fallback': 'stay' }[key] ?? '2';
      expect(reports(new BlissSVGBuilder(`[${key}=${value}]B313`))).toEqual([['MISPLACED_CAPTION', `${key}=${value}`]]);
    });
  });

  describe('when the constants the release gates read are read', () => {
    it('gives the proposed size, distance and push target', () => {
      expect(CAPTION_DEFAULT_SIZE).toBe(3.4);
      expect(CAPTION_DISTANCE).toBe(0.75);
      expect(CAPTION_PUSH_TARGET).toBe('band-edge');
    });

    it('gives the proposed meaning of the offset through a flip', () => {
      expect(CAPTION_FLIP_OFFSET).toBe('toward-symbols');
    });

    it('gives the share of a caption\'s size its row takes above and below the baseline', () => {
      expect(CAPTION_ROW_ABOVE).toBe(0.736);
      expect(CAPTION_ROW_BELOW).toBe(0.205);
    });

    it('gives the size of the built-in letters and the top a text reports', () => {
      expect(TEXT_EM_SIZE).toBe(2048 / 356);
      expect(TEXT_BOX_TOP).toBe(11);
    });
  });
});
