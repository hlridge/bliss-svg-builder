/**
 * Pins that a definition's `defaultOptions` cannot hold a caption, the count
 * of words a caption is written for, or any of the five options that place and
 * style a caption. A definition says what a character is,
 * and a caption belongs to a word, so as a default it would stand on every use
 * of the definition where nothing draws it. `define()` reports one in `errors`
 * and registers nothing; `patchDefinition()` throws and changes nothing.
 *
 * Covers:
 * - `caption`, `captionSpan` and `caption-span` on each define path (glyph,
 *   shape, external glyph, bare alias, word alias) and through
 *   `patchDefinition()`, named as typed.
 * - The five that place and style a caption (`captionPosition`,
 *   `captionOffset`, `captionFallback`, `captionSize`, `captionColor`), in
 *   both spellings, on each define path and through `patchDefinition()`.
 * - A whitespace-padded spelling, which is the same key at the next boundary.
 * - What the refusal says, word for word.
 * - What must not change: a caption written in a definition's code string, as
 *   a block or in its own bracket, is still read; a caption written where a
 *   custom code is used is the word's, as on a built-in code; a name that only
 *   resembles a caption key is no caption key.
 *
 * Does NOT cover:
 * - The other keys this guard refuses (position, kerning, `key`), see
 *   `BlissSVGBuilder.definition-use-site-options.test.js`.
 * - How a caption block in a code string is read, see
 *   `BlissSVGBuilder.definition-regions.test.js`.
 * - Captions on words, see `BlissSVGBuilder.caption-storage.test.js`.
 */

import { describe, it, expect, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

const CAPTION_KEYS = ['caption', 'captionSpan', 'caption-span'];

// The five that place and style a caption, in both spellings, each with a
// value the key takes, so nothing but its place can be what is refused.
const PLACEMENT_DEFAULTS = [
  ['captionPosition', 'top'], ['caption-position', 'top'],
  ['captionOffset', -2], ['caption-offset', -2],
  ['captionFallback', 'stay'], ['caption-fallback', 'stay'],
  ['captionSize', 4], ['caption-size', 4],
  ['captionColor', 'red'], ['caption-color', 'red'],
];

const DEFINE_PATHS = [
  ['glyph', { type: 'glyph', codeString: 'B291' }],
  ['shape', { type: 'shape', codeString: 'HL8;VL8' }],
  ['external glyph', { type: 'externalGlyph', getPath: (x, y) => `M${x},${y}h2v8h-2z`, width: 2, char: 't' }],
  ['bare alias', { codeString: 'B291' }],
  ['word alias', { codeString: 'B291/B313' }],
];

// One code per row, so a row that wrongly registers cannot make a later row
// read `skipped` instead of its own result.
const REFUSAL_MATRIX = DEFINE_PATHS.flatMap(([path, definition], p) =>
  CAPTION_KEYS.map((key, k) => [key, path, definition, `DCD${p}${k}`]));

const PLACEMENT_MATRIX = DEFINE_PATHS.flatMap(([path, definition], p) =>
  PLACEMENT_DEFAULTS.map(([key, value], k) => [key, path, definition, value, `DCDV${p}${k}`]));

const registered = [];
const defineKept = (definitions) => {
  registered.push(...Object.keys(definitions));
  return BlissSVGBuilder.define(definitions);
};

afterAll(() => {
  for (const code of registered) BlissSVGBuilder.removeDefinition(code);
});

describe('BlissSVGBuilder definition caption defaults', () => {
  describe('when a definition declares a caption key in defaultOptions', () => {
    it.each(REFUSAL_MATRIX)('refuses %s on the %s path, naming it as typed', (key, _path, definition, code) => {
      const result = BlissSVGBuilder.define({ [code]: { ...definition, defaultOptions: { [key]: 2 } } });
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain(`the caption option "${key}"`);
      expect(result.defined).toEqual([]);
      expect(BlissSVGBuilder.isDefined(code)).toBe(false);
    });

    it.each(CAPTION_KEYS.map((key, k) => [key, `DCDP${k}`]))(
      'refuses %s through patchDefinition(), changing nothing',
      (key, code) => {
        defineKept({ [code]: { type: 'glyph', codeString: 'B291', defaultOptions: { color: 'red' } } });
        expect(() => BlissSVGBuilder.patchDefinition(code, { codeString: 'C8', defaultOptions: { [key]: 2 } }))
          .toThrow(`the caption option "${key}"`);
        expect(BlissSVGBuilder.getDefinition(code).codeString).toBe('B291');
        expect(BlissSVGBuilder.getDefinition(code).defaultOptions).toEqual({ color: 'red' });
      },
    );

    it.each([
      [' caption', '[caption=...]|', 'DCDPAD0'],
      ['captionSpan ', '[caption-span=...]|', 'DCDPAD1'],
    ])('refuses the padded spelling %j as the key it becomes', (key, remedy, code) => {
      const result = BlissSVGBuilder.define({ [code]: { codeString: 'B291', defaultOptions: { [key]: 2 } } });
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain(`the caption option "${key}"`);
      expect(result.errors[0]).toContain(remedy);
      expect(BlissSVGBuilder.isDefined(code)).toBe(false);
    });

    it('refuses the definition whole when a caption stands beside a default it may hold', () => {
      const result = BlissSVGBuilder.define({ DCDMIX: { codeString: 'B291', defaultOptions: { color: 'red', caption: 'hi' } } });
      expect(result.errors).toHaveLength(1);
      expect(BlissSVGBuilder.isDefined('DCDMIX')).toBe(false);
    });
  });

  describe('when a definition declares an option that places or styles a caption in defaultOptions', () => {
    it.each(PLACEMENT_MATRIX)('refuses %s on the %s path, naming it as typed', (key, _path, definition, value, code) => {
      const result = BlissSVGBuilder.define({ [code]: { ...definition, defaultOptions: { [key]: value } } });
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain(`the caption option "${key}"`);
      expect(result.defined).toEqual([]);
      expect(BlissSVGBuilder.isDefined(code)).toBe(false);
    });

    it.each(PLACEMENT_DEFAULTS.map(([key, value], k) => [key, value, `DCDVP${k}`]))(
      'refuses %s through patchDefinition(), changing nothing',
      (key, value, code) => {
        defineKept({ [code]: { type: 'glyph', codeString: 'B291', defaultOptions: { color: 'red' } } });
        expect(() => BlissSVGBuilder.patchDefinition(code, { defaultOptions: { [key]: value } }))
          .toThrow(`the caption option "${key}"`);
        expect(BlissSVGBuilder.getDefinition(code).defaultOptions).toEqual({ color: 'red' });
      },
    );

    it('sends the key to the word in its bracket spelling', () => {
      const { errors } = BlissSVGBuilder.define({ DCDVMSG: { type: 'glyph', codeString: 'B291', defaultOptions: { captionSize: 4 } } });
      expect(errors).toEqual([
        '"DCDVMSG": define("DCDVMSG"): defaultOptions cannot include the caption option "captionSize"; a caption belongs to a word, not to a character, so no use of the definition would act on it. Set it on the word where the code is used instead ([caption-size=...]|).',
      ]);
    });

    it('still registers a definition whose code string writes one, and reports it where it is used', () => {
      const result = defineKept({ DCDVCS: { codeString: '[caption-size=4]B291' } });
      expect(result.errors).toEqual([]);
      const builder = new BlissSVGBuilder('DCDVCS');
      expect(builder.toString()).toBe('[caption-size=4]>B291');
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['MISPLACED_CAPTION', 'caption-size=4']]);
    });
  });

  describe('when the refusal is read', () => {
    it('says a caption belongs to a word, and where to write it', () => {
      const { errors } = BlissSVGBuilder.define({ DCDMSG0: { type: 'glyph', codeString: 'B291', defaultOptions: { caption: 'hi' } } });
      expect(errors).toEqual([
        '"DCDMSG0": define("DCDMSG0"): defaultOptions cannot include the caption option "caption"; a caption belongs to a word, not to a character, so no use of the definition would act on it. Set it on the word where the code is used instead ([caption=...]|).',
      ]);
    });

    it('names the count as typed and sends it to the word in its stored spelling', () => {
      const { errors } = BlissSVGBuilder.define({ DCDMSG1: { codeString: 'B291', defaultOptions: { captionSpan: 2 } } });
      expect(errors).toEqual([
        '"DCDMSG1": define("DCDMSG1"): defaultOptions cannot include the caption option "captionSpan"; a caption belongs to a word, not to a character, so no use of the definition would act on it. Set it on the word where the code is used instead ([caption-span=...]|).',
      ]);
    });

    it('names patchDefinition() as the call that refused', () => {
      defineKept({ DCDMSG2: { codeString: 'B291' } });
      expect(() => BlissSVGBuilder.patchDefinition('DCDMSG2', { defaultOptions: { caption: 'hi' } }))
        .toThrow('patchDefinition("DCDMSG2"): defaultOptions cannot include the caption option "caption"');
    });
  });

  describe('when a caption is written in a definition\'s code string', () => {
    it.each([
      ['a block', 'B291{hi}', 'DCDCS0'],
      ['its own bracket', '[caption=hi]B291', 'DCDCS1'],
    ])('still registers the definition that writes it as %s, and reports the caption where it is used', (_form, codeString, code) => {
      const result = defineKept({ [code]: { codeString } });
      expect(result.errors).toEqual([]);
      expect(result.defined).toEqual([code]);
      const builder = new BlissSVGBuilder(code);
      expect(builder.toString()).toBe('[caption=hi]>B291');
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['MISPLACED_CAPTION', 'caption=hi']]);
    });
  });

  describe('when a caption is written where a custom code is used', () => {
    it('is the word\'s caption, as on a built-in code', () => {
      defineKept({ DCDUSE: { type: 'glyph', codeString: 'B291', defaultOptions: { color: 'red' } } });
      const builder = new BlissSVGBuilder('DCDUSE{hi}');
      expect(builder.toJSON().groups[0].options).toEqual({ caption: 'hi' });
      expect(builder.toString({ preserve: true })).toBe('DCDUSE{hi}');
    });
  });

  describe('when a default\'s name only resembles a caption key', () => {
    it.each([['Caption', 'DCDLIKE0'], ['captionspan', 'DCDLIKE1']])('registers %s, which is no caption key', (key, code) => {
      const result = defineKept({ [code]: { codeString: 'B291', defaultOptions: { [key]: 'hi' } } });
      expect(result.errors).toEqual([]);
      expect(result.defined).toEqual([code]);
    });
  });
});
