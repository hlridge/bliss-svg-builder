import { describe, it, expect, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins `type: 'shape'` definitions: composite (codeString-based) custom
 * shapes decompose to their built-in shape primitives in toString output
 * (with coordinate adjustment for positioned references), while primitive
 * (getPath-based) custom shapes preserve their custom name (no codeString
 * to decompose into).
 *
 * Covers:
 * - Composite shape decomposition with coordinate adjustment for positioned shapes.
 * - Composite shapes nested through glyph compositions and through other shapes.
 * - Primitive (getPath) shapes preserve their name (no codeString to decompose).
 * - Preserve option for toString on a composite shape.
 * - define() validation: a `type: 'shape'` codeString may only reference other shapes
 *   (built-in primitives or custom shapes); not B-code glyphs, custom glyphs, or external glyphs.
 * - A letter in any spelling refused by define() and patchDefinition() alike, as `Xa`
 *   is: one drawn as text, under a bracket, a coordinate or a head
 *   marker, as a part; a run of outlined letters refused as a word.
 * - define() circular reference detection on shapes (self, chain A->B->A).
 *
 * Does NOT cover:
 * - Typeless aliases, see `BlissSVGBuilder.custom-aliases.test.js`.
 * - `type: 'glyph'` definitions, see `BlissSVGBuilder.custom-glyphs.test.js`.
 * - Built-in shape primitives (HL, VL, C8, DOT, etc.), see
 *   `BlissSVGBuilder.shapes.test.js`.
 */

const customCodes = [];
afterEach(() => {
  for (const code of customCodes) {
    try { BlissSVGBuilder.removeDefinition(code); } catch {}
  }
  customCodes.length = 0;
});

function track(code) {
  customCodes.push(code);
  return code;
}

function defineAndTrack(definitions, options) {
  customCodes.push(...Object.keys(definitions));
  return BlissSVGBuilder.define(definitions, options);
}

describe('BlissSVGBuilder custom shapes', () => {

  describe('when serializing a composite custom shape via toString', () => {
    it('decomposes the shape to its built-in shape primitives', () => {
      defineAndTrack({
        'CROSS': { type: 'shape', codeString: 'HL8:0,4;VL8:4,0' }
      });
      const str = new BlissSVGBuilder('CROSS:0,8').toString();
      expect(str).not.toContain('CROSS');
      expect(str).toContain('HL8');
      expect(str).toContain('VL8');
    });

    it('adjusts coordinates when the composite shape is positioned', () => {
      defineAndTrack({
        'CROSS': { type: 'shape', codeString: 'HL8:0,4;VL8:4,0' }
      });
      // CROSS at position 0,8 adds (0,8) to each internal shape position.
      const str = new BlissSVGBuilder('CROSS:0,8').toString();
      expect(str).toContain('HL8:0,12');
      expect(str).toContain('VL8:4,8');
    });

    it('decomposes a composite shape used inside a glyph composition', () => {
      defineAndTrack({
        'CROSS': { type: 'shape', codeString: 'HL8:0,4;VL8:4,0' }
      });
      defineAndTrack({
        'CROSSGLYPH': { type: 'glyph', codeString: 'CROSS:0,8' }
      });
      const str = new BlissSVGBuilder('CROSSGLYPH').toString();
      expect(str).not.toContain('CROSS');
      expect(str).toContain('HL8');
      expect(str).toContain('VL8');
    });

    it('decomposes nested composite shapes (shapes referencing shapes)', () => {
      defineAndTrack({
        'HALFCROSS': { type: 'shape', codeString: 'HL8:0,4;VL4:4,0' }
      });
      defineAndTrack({
        'FULLCROSS': { type: 'shape', codeString: 'HALFCROSS;HALFCROSS:0,4' }
      });
      const str = new BlissSVGBuilder('FULLCROSS:0,8').toString();
      expect(str).not.toContain('HALFCROSS');
      expect(str).not.toContain('FULLCROSS');
      expect(str).toContain('HL8');
      expect(str).toContain('VL4');
    });

    it('produces SVG byte-identical to the inlined shape primitives', () => {
      defineAndTrack({
        'CROSS': { type: 'shape', codeString: 'HL8:0,4;VL8:4,0' }
      });
      const fromCustom = new BlissSVGBuilder('CROSS:0,8').svgCode;
      const fromDirect = new BlissSVGBuilder('HL8:0,12;VL8:4,8').svgCode;
      expect(fromCustom).toBe(fromDirect);
    });
  });

  describe('when serializing a primitive (getPath-based) custom shape', () => {
    it('preserves the custom name (getPath shapes have no codeString to decompose)', () => {
      defineAndTrack({
        'DIAMOND': {
          type: 'shape',
          getPath: (x, y) => {
            const cx = x + 4, cy = y + 4;
            return `M${cx},${y} L${x + 8},${cy} L${cx},${y + 8} L${x},${cy} Z`;
          },
          width: 8,
          height: 8
        }
      });
      const str = new BlissSVGBuilder('DIAMOND:0,8').toString();
      expect(str).toBe('DIAMOND:0,8');
    });
  });

  describe('when serializing a composite custom shape with preserve', () => {
    it('keeps the custom name on a positioned composite shape', () => {
      defineAndTrack({
        'CROSS': { type: 'shape', codeString: 'HL8:0,4;VL8:4,0' }
      });
      const str = new BlissSVGBuilder('CROSS:0,8').toString({ preserve: true });
      expect(str).toBe('CROSS:0,8');
    });
  });

  describe('when define() validates shape references', () => {
    it('rejects a shape referencing a B-code glyph', () => {
      const result = BlissSVGBuilder.define({
        'BADSHAPE': { type: 'shape', codeString: 'B431:0,8' }
      });
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.defined).not.toContain('BADSHAPE');
    });

    it('rejects a shape referencing a custom glyph', () => {
      defineAndTrack({ 'MYGLYPH': { type: 'glyph', codeString: 'H:0,8' } });
      const result = BlissSVGBuilder.define({
        'BADSHAPE': { type: 'shape', codeString: 'MYGLYPH:0,8' }
      });
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.defined).not.toContain('BADSHAPE');
    });

    it('rejects a shape referencing an external glyph', () => {
      const result = BlissSVGBuilder.define({
        'BADSHAPE': { type: 'shape', codeString: 'Xa:0,8' }
      });
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.defined).not.toContain('BADSHAPE');
    });

    it('accepts a shape referencing built-in shape primitives', () => {
      const code = track('GOODSHAPE');
      const result = BlissSVGBuilder.define({
        [code]: { type: 'shape', codeString: 'HL8:0,4;VL8:4,0' }
      });
      expect(result.defined).toContain(code);
    });

    it('accepts a shape referencing other custom shapes', () => {
      defineAndTrack({ 'MYSHAPE': { type: 'shape', codeString: 'HL8;VL8' } });
      const code = track('COMPSHAPE');
      const result = BlissSVGBuilder.define({
        [code]: { type: 'shape', codeString: 'MYSHAPE:0,0;MYSHAPE:4,4' }
      });
      expect(result.defined).toContain(code);
    });
  });

  describe('when a shape holds other spellings of letters', () => {
    // note: an `X` code with no outline is a letter drawn as text; it was
    // accepted because the reference check skipped codes it did not know.
    // An X run is stored as the inline text it means, so the refusal names
    // the text.
    const LETTER_SPELLINGS = [
      ['Xλ', '!λ!'],
      ['Xaλ', '!aλ!'],
      ['[color=red]Xλ', '!λ!'],
      ['HL8;Xλ:2,0', '!λ!'],
      ['Xλ^', '!λ!'],
    ];
    // note: the old internal key `XTXT_` spells no letter. It is a code name
    // like any other, and a shape may hold a name that is not defined, which
    // is reported where the shape is used.
    const KEY_SPELLINGS = [
      ['XTXT_λ', 'XTXT_λ'],
      ['XTXT_aλ', 'XTXT_aλ'],
      ['HL8;XTXT_λ:2,0', 'XTXT_λ'],
    ];

    it.each(LETTER_SPELLINGS)('define() refuses %s as it refuses Xa, naming %s', (codeString, letter) => {
      const result = BlissSVGBuilder.define({ [track('LETTER_SHAPE')]: { type: 'shape', codeString } });
      expect(result.defined).toEqual([]);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain(`cannot reference externalGlyph "${letter}"`);
    });

    it.each(LETTER_SPELLINGS)('patchDefinition() refuses %s as it refuses Xa, naming %s', (codeString, letter) => {
      defineAndTrack({ PATCHED_SHAPE: { type: 'shape', codeString: 'HL8' } });
      const before = new BlissSVGBuilder('PATCHED_SHAPE').svgCode;
      expect(() => BlissSVGBuilder.patchDefinition('PATCHED_SHAPE', { codeString }))
        .toThrow(`cannot reference externalGlyph "${letter}"`);
      expect(new BlissSVGBuilder('PATCHED_SHAPE').svgCode).toBe(before);
    });

    it('refuses Xab, a run of outlined letters, for the letters it writes, naming the text', () => {
      const result = BlissSVGBuilder.define({ [track('LETTER_SHAPE')]: { type: 'shape', codeString: 'Xab' } });
      expect(result.defined).toEqual([]);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('cannot reference externalGlyph "!ab!"');
    });

    it.each(KEY_SPELLINGS)('define() takes %s as a shape holding a name that is not defined, %s', (codeString, name) => {
      const result = BlissSVGBuilder.define({ [track('LETTER_SHAPE')]: { type: 'shape', codeString } });
      expect(result.defined).toEqual(['LETTER_SHAPE']);
      expect(result.errors).toEqual([]);
      expect(new BlissSVGBuilder('LETTER_SHAPE').warnings.map(({ code, source }) => [code, source]))
        .toEqual([['UNKNOWN_CODE', name]]);
    });

    it.each(KEY_SPELLINGS)('patchDefinition() takes %s as a shape holding a name that is not defined, %s', (codeString, name) => {
      defineAndTrack({ PATCHED_SHAPE: { type: 'shape', codeString: 'HL8' } });
      BlissSVGBuilder.patchDefinition('PATCHED_SHAPE', { codeString });
      expect(new BlissSVGBuilder('PATCHED_SHAPE').warnings.map(({ code, source }) => [code, source]))
        .toEqual([['UNKNOWN_CODE', name]]);
    });

    it('takes XTXT_ab as one name that is not defined, no word of letters', () => {
      const result = BlissSVGBuilder.define({ [track('LETTER_SHAPE')]: { type: 'shape', codeString: 'XTXT_ab' } });
      expect(result.defined).toEqual(['LETTER_SHAPE']);
      expect(result.errors).toEqual([]);
      expect(new BlissSVGBuilder('LETTER_SHAPE').warnings.map(({ code, source }) => [code, source]))
        .toEqual([['UNKNOWN_CODE', 'XTXT_ab']]);
    });
  });

  describe('when define() detects circular shape references', () => {
    it('rejects a self-referencing shape', () => {
      const result = BlissSVGBuilder.define({
        'SELFSHAPE': { type: 'shape', codeString: 'SELFSHAPE:0,0' }
      });
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('rejects a circular shape chain A -> B -> A', () => {
      defineAndTrack({ 'SHAPEA': { type: 'shape', codeString: 'HL8' } });
      defineAndTrack({ 'SHAPEB': { type: 'shape', codeString: 'SHAPEA:0,0' } });
      // Redefine SHAPEA to reference SHAPEB, closing the loop.
      const result = BlissSVGBuilder.define(
        { 'SHAPEA': { type: 'shape', codeString: 'SHAPEB:0,0' } },
        { overwrite: true }
      );
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });
});
