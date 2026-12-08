import { describe, it, expect, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins preserve completeness for typed entities at character level
 * (run-to-stable preserve-completeness chunk): `preserve` keeps the name of
 * a custom typed shape standalone, whatever its anatomy, and keeps the
 * WRITTEN alias name over a custom typed glyph/indicator/shape target,
 * via the glyph-level recording channel restored only for a clean instance
 * of the definition's anatomy.
 *
 * Covers:
 * - Standalone typed shapes: sole-part, multi-part, decorated anatomy,
 *   in-word and option-prefixed forms.
 * - Bare aliases to custom typed targets (glyph, indicator, shape) keeping
 *   the written name, including chains and decorated-anatomy round-trips.
 * - Divergence safety: a mutated glyph decomposes (or re-emits the typed
 *   target's delta) instead of keeping a stale written name.
 * - Glyph-level toJSON restore, public no-leak in both modes, re-ingest
 *   round-trips, object-input parity, mutation and merge survival.
 * - Anatomy spelled any way the save does not reproduce (a zero or half
 *   coordinate, a trailing comma, a position written as an option, an option
 *   under its kebab name): the consult compares the glyph's parts with the
 *   parts the name parses to, never with the definition's text, so every
 *   spelling keeps the name on both surfaces.
 * - Built-in, letter-alias, and multi-code-shorthand guardrails.
 *
 * Does NOT cover:
 * - A typed glyph's OWN name after one of its parts changed, see
 *   `BlissSVGBuilder.preserve-divergence.test.js`.
 * - Bare aliases to BUILT-IN targets at character level (the part-level
 *   side channel), see `BlissSVGBuilder.char-alias-preserve.test.js`.
 * - `type: 'glyph'` identity and indicator-delta mechanics, see
 *   `BlissSVGBuilder.custom-glyphs.test.js`.
 * - `;`-part-slot preserve channels, see
 *   `BlissSVGBuilder.custom-definition-serialization.test.js`.
 * - merge() identity survival for a typed glyph's OWN name (the deep-default
 *   recording), see `BlissSVGBuilder.merge-name-preserve.test.js`.
 */

const customCodes = [];
afterEach(() => {
  for (const code of customCodes) {
    try { BlissSVGBuilder.removeDefinition(code); } catch {}
  }
  customCodes.length = 0;
});

function defineAndTrack(definitions, options) {
  customCodes.push(...Object.keys(definitions));
  return BlissSVGBuilder.define(definitions, options);
}

// The chunk's canonical fixture set: typed shapes, typed glyphs, and bare
// aliases onto them (facet 1 = MYSH*, facet 2 = ALGL/TAL).
const defineTypedFixtures = () => defineAndTrack({
  MYSH1: { type: 'shape', codeString: 'C8' },
  MYSH2: { type: 'shape', codeString: 'C8;C2:3,3' },
  MYGL1: { type: 'glyph', codeString: 'C8' },
  MYGLYPH: { type: 'glyph', codeString: 'C8;C2:3,3' },
  ALGL: { codeString: 'MYGL1' },
  TAL: { codeString: 'MYGLYPH' },
  ALSH2: { codeString: 'MYSH2' },
});

describe('BlissSVGBuilder typed-name preserve', () => {

  describe('when preserve serializes a standalone typed shape', () => {
    it('keeps a sole-part shape name with stable render', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('MYSH1');
      expect(b.toString()).toBe('C8');
      expect(b.toString({ preserve: true })).toBe('MYSH1');
      expect(b.warnings).toEqual([]);
      expect(new BlissSVGBuilder(b.toString({ preserve: true })).svgCode).toBe(b.svgCode);
    });

    it('keeps a multi-part shape name with stable render', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('MYSH2');
      expect(b.toString()).toBe('C8;C2:3,3');
      expect(b.toString({ preserve: true })).toBe('MYSH2');
      expect(new BlissSVGBuilder(b.toString({ preserve: true })).svgCode).toBe(b.svgCode);
    });

    it('keeps the name in-word and under an option prefix', () => {
      defineTypedFixtures();
      expect(new BlissSVGBuilder('B313/MYSH1').toString({ preserve: true })).toBe('B313/MYSH1');
      expect(new BlissSVGBuilder('[color=red]MYSH1').toString({ preserve: true }))
        .toBe('[color=red]MYSH1');
    });

    it('keeps a decorated-anatomy shape name without leaking anatomy coordinates', () => {
      defineAndTrack({ MYSHP: { type: 'shape', codeString: 'C8:2,3' } });
      const b = new BlissSVGBuilder('MYSHP');
      // the anatomy's own :2,3 must not resurface as an instance suffix
      const emitted = b.toString({ preserve: true });
      expect(emitted).toBe('MYSHP');
      expect(new BlissSVGBuilder(emitted).svgCode).toBe(b.svgCode);
    });

    it.each([
      ['C8:3,'],
      ['[stroke-width=0.5]>C8;C2'],
    ])('keeps the name of a shape whose definition spells %s, on both surfaces', (codeString) => {
      defineAndTrack({ SHSPELT: { type: 'shape', codeString } });
      const b = new BlissSVGBuilder('SHSPELT');
      expect(b.toString({ preserve: true })).toBe('SHSPELT');
      expect(b.toJSON({ preserve: true }).groups[0].glyphs[0].codeName).toBe('SHSPELT');
      expect(new BlissSVGBuilder(b.toString({ preserve: true })).svgCode).toBe(b.svgCode);
    });

    it('keeps default emission decomposed and byte-stable', () => {
      defineTypedFixtures();
      // pins default byte-identity: the recording is preserve-only
      expect(new BlissSVGBuilder('MYSH2').toString()).toBe('C8;C2:3,3');
      expect(new BlissSVGBuilder('[color=red]MYSH1').toString()).toBe('[color=red]C8');
      const pub = new BlissSVGBuilder('MYSH2').toJSON().groups[0].glyphs[0];
      expect(pub.codeName).toBeUndefined();
      expect(Object.hasOwn(pub, '_aliasCodeName')).toBe(false);
    });
  });

  describe('when preserve serializes a bare alias to a custom typed target', () => {
    it('keeps the written name over a sole-part typed glyph target', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('ALGL');
      expect(b.toString()).toBe('C8');
      expect(b.toString({ preserve: true })).toBe('ALGL');
      expect(new BlissSVGBuilder(b.toString({ preserve: true })).svgCode).toBe(b.svgCode);
    });

    it('keeps the written name over a multi-part typed glyph target', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('TAL');
      expect(b.toString({ preserve: true })).toBe('TAL');
      expect(new BlissSVGBuilder(b.toString({ preserve: true })).svgCode).toBe(b.svgCode);
    });

    it('keeps the written name over a custom typed indicator target', () => {
      defineAndTrack({ MYIND2: { type: 'glyph', isIndicator: true, codeString: 'C2' } });
      defineAndTrack({ ALIND: { codeString: 'MYIND2' } });
      expect(new BlissSVGBuilder('ALIND').toString({ preserve: true })).toBe('ALIND');
    });

    it('keeps the written name over a multi-part typed shape target', () => {
      defineTypedFixtures();
      expect(new BlissSVGBuilder('ALSH2').toString({ preserve: true })).toBe('ALSH2');
    });

    it('keeps the written name over a decorated-anatomy shape target with stable render', () => {
      defineAndTrack({ MYSHP: { type: 'shape', codeString: 'C8:2,3' } });
      defineAndTrack({ ALSHP: { codeString: 'MYSHP' } });
      const b = new BlissSVGBuilder('ALSHP');
      const emitted = b.toString({ preserve: true });
      // regression: emitted 'ALSHP:2,3' before this chunk, which re-parsed
      // to a shifted render (anatomy coordinates doubled as instance ones)
      expect(emitted).toBe('ALSHP');
      expect(new BlissSVGBuilder(emitted).svgCode).toBe(b.svgCode);
    });

    it('keeps the written name over an option-decorated shape anatomy with stable render', () => {
      defineAndTrack({ MYSHOP: { type: 'shape', codeString: '[color=red]>C8' } });
      defineAndTrack({ ALSHOP: { codeString: 'MYSHOP' } });
      const b = new BlissSVGBuilder('ALSHOP');
      const emitted = b.toString({ preserve: true });
      expect(emitted).toBe('ALSHOP');
      expect(new BlissSVGBuilder(emitted).svgCode).toBe(b.svgCode);
    });

    it('keeps the written name over a position-option anatomy', () => {
      // regression: the consult compared the glyph against the definition's
      // TEXT, and the save spells a part position as a coordinate, so `[x=2]>S8`
      // was compared against `S8:2` and a clean instance read as a changed one.
      // Was a gated deferral until the comparison moved onto parsed parts.
      defineAndTrack({ GLX: { type: 'glyph', codeString: '[x=2]>S8' } });
      defineAndTrack({ ALX: { codeString: 'GLX' } });
      const b = new BlissSVGBuilder('ALX');
      expect(b.toString()).toBe('S8:2');
      expect(b.toString({ preserve: true })).toBe('ALX');
      expect(b.toJSON({ preserve: true }).groups[0].glyphs[0].codeName).toBe('ALX');
      expect(new BlissSVGBuilder(b.toString({ preserve: true })).svgCode).toBe(b.svgCode);
    });

    it('keeps that same anatomy name when the definition spells the position as a coordinate', () => {
      // One composition, one render: the row above and this one must give the
      // same answer, since the only difference is how the DEFINITION spelled
      // its position.
      defineAndTrack({ GLC: { type: 'glyph', codeString: 'S8:2' } });
      defineAndTrack({ ALC: { codeString: 'GLC' } });
      const b = new BlissSVGBuilder('ALC');
      expect(b.toString()).toBe('S8:2');
      expect(b.toString({ preserve: true })).toBe('ALC');
      expect(b.toJSON({ preserve: true }).groups[0].glyphs[0].codeName).toBe('ALC');
    });

    it.each([
      ['[x=0]>S8'],
      ['[y=3]>S8'],
      ['S8:3,'],
      ['[stroke-width=0.5]>S8'],
    ])('keeps the written name over a glyph whose definition spells its part %s', (codeString) => {
      // regression: `[x=0]>S8` kept the name in 1.0.0 and lost it during 1.1.0
      // development; `[stroke-width=0.5]>S8` lost it on the toJSON surface only,
      // once toJSON started publishing the option as `strokeWidth`
      defineAndTrack({ GLSPELT: { type: 'glyph', codeString } });
      defineAndTrack({ ALSPELT: { codeString: 'GLSPELT' } });
      const b = new BlissSVGBuilder('ALSPELT');
      expect(b.toString({ preserve: true })).toBe('ALSPELT');
      expect(b.toJSON({ preserve: true }).groups[0].glyphs[0].codeName).toBe('ALSPELT');
      expect(new BlissSVGBuilder(b.toString({ preserve: true })).svgCode).toBe(b.svgCode);
    });

    it('keeps the outermost written name through an alias chain', () => {
      defineTypedFixtures();
      defineAndTrack({ AL2GL: { codeString: 'ALGL' } });
      expect(new BlissSVGBuilder('AL2GL').toString({ preserve: true })).toBe('AL2GL');
    });

    it('keeps the name in-word and under an option prefix', () => {
      defineTypedFixtures();
      expect(new BlissSVGBuilder('B313/ALGL').toString({ preserve: true })).toBe('B313/ALGL');
      expect(new BlissSVGBuilder('[color=red]ALGL').toString({ preserve: true }))
        .toBe('[color=red]ALGL');
    });
  });

  describe('when the glyph diverges from the definition anatomy', () => {
    it('re-emits the typed target delta after applyIndicators', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('ALGL');
      b.glyph(0).applyIndicators('B81');
      // pins the clean-anatomy gate: 'ALGL;B81' would drop B81 on reparse
      // (a `;`-part on a bare-alias base is misplaced), so the typed target
      // name carries the delta instead
      const emitted = b.toString({ preserve: true });
      expect(emitted).toBe('MYGL1;B81');
      expect(new BlissSVGBuilder(emitted).svgCode).toBe(b.svgCode);
    });

    it('writes a diverged shape as its delta instead of a stale name', () => {
      // re-pinned at C23 (D3): was "decomposes a diverged shape" to
      // `C8;C2:3,3;B81`. The shape written alone is one part named after it,
      // which keeps its name beside the added part
      defineTypedFixtures();
      const b = new BlissSVGBuilder('MYSH2');
      b.glyph(0).addPart('B81');
      const saved = b.toString({ preserve: true });
      expect(saved).toBe('MYSH2;B81');
      expect(new BlissSVGBuilder(saved).svgCode).toBe(b.svgCode);
    });

    it('saves a saved object that names a shape but carries no parts, on both surfaces, without throwing', () => {
      // pins the consult's parts guard: a glyph authored with a name and no
      // parts has nothing to compare, and must not crash either save (what it
      // saves as is backlog row "A glyph authored with only codeName")
      defineTypedFixtures();
      const b = new BlissSVGBuilder({ groups: [{ glyphs: [{ codeName: 'MYSH2' }] }] });
      expect(() => b.toString({ preserve: true })).not.toThrow();
      expect(() => b.toJSON({ preserve: true })).not.toThrow();
    });

    it('ignores a hand-authored stale glyph recording', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder({
        groups: [{ glyphs: [{ _aliasCodeName: 'MYSH2', parts: [{ codeName: 'C8' }] }] }],
      });
      expect(b.toString({ preserve: true })).toBe('C8');
    });

    it('never restores a name onto multi-code shorthand ink', () => {
      defineAndTrack({ PAIRISH: { codeString: 'B1103;B81' } });
      defineAndTrack({ SHORT: { codeString: 'PAIRISH' } });
      // pins the identity requirement in the consult: the chain bottoms out
      // at a bare shorthand definition, so even anatomy-identical ink stays
      // expanded (shorthand always serializes expanded)
      const b = new BlissSVGBuilder({
        groups: [{ glyphs: [{ _aliasCodeName: 'SHORT', parts: [{ codeName: 'B1103' }, { codeName: 'B81' }] }] }],
      });
      expect(b.toString({ preserve: true })).toBe('B1103;B81');
    });

    it('falls back to the typed name when the alias definition is gone', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('ALGL');
      BlissSVGBuilder.removeDefinition('ALGL');
      expect(b.toString({ preserve: true })).toBe('MYGL1');
    });
  });

  describe('when a word-level overlay rides the alias', () => {
    it('keeps the written name beside the overlay and the typed delta when flattened', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('ALGL;;B81');
      expect(b.toString({ preserve: true })).toBe('ALGL;;B81');
      const flattened = b.toString({ flattenIndicators: true, preserve: true });
      expect(flattened).toBe('MYGL1;B81');
      expect(new BlissSVGBuilder(flattened).svgCode).toBe(b.svgCode);
    });
  });

  describe('when toJSON carries the restored name', () => {
    it('restores the name at glyph level, over the one part the definition is', () => {
      // re-pinned at C23 (D2, D3): was "... and keeps parts resolved" (`C8`,
      // and `C8`, `C2`). A typed definition written alone is one part named
      // after it, which the JSON writes by its own name
      defineTypedFixtures();
      const alias = new BlissSVGBuilder('ALGL').toJSON({ preserve: true }).groups[0].glyphs[0];
      expect(alias.codeName).toBe('ALGL');
      expect(alias.parts.map(p => p.codeName)).toEqual(['MYGL1']);
      const shape = new BlissSVGBuilder('MYSH2').toJSON({ preserve: true }).groups[0].glyphs[0];
      expect(shape.codeName).toBe('MYSH2');
      expect(shape.parts.map(p => p.codeName)).toEqual(['MYSH2']);
      // pins one consult for both surfaces: toJSON must judge a decorated part
      // the way toString does, or the two preserve surfaces diverge
      // (preserve-completeness review, 2026-07-23)
      defineAndTrack({ MYSHOP: { type: 'shape', codeString: '[color=red]>C8' } });
      const decorated = new BlissSVGBuilder('MYSHOP').toJSON({ preserve: true }).groups[0].glyphs[0];
      expect(decorated.codeName).toBe('MYSHOP');
    });

    it('restores the name over an anatomy written with a zero or half coordinate', () => {
      // the coordinate sibling of the row above: a written zero is a position
      // (`:0,0` pins a part where no coordinate would let it be placed), and one
      // axis is not two, so judging an axis by its value, or reading `:3` as
      // `:3,0`, would read a clean instance as a changed one and silently drop
      // the author's name
      defineAndTrack({
        PPZERO: { type: 'glyph', codeString: 'B291;C8:0,0' },
        PPHALF: { type: 'glyph', codeString: 'B291;C8:3' },
        ALZERO: { codeString: 'PPZERO' },
        ALHALF: { codeString: 'PPHALF' },
      });
      for (const code of ['PPZERO', 'PPHALF', 'ALZERO', 'ALHALF']) {
        const b = new BlissSVGBuilder(code);
        const json = b.toJSON({ preserve: true });
        expect(json.groups[0].glyphs[0].codeName).toBe(code);
        expect(new BlissSVGBuilder(json).svgCode).toBe(b.svgCode);
      }
    });

    it('leaks no glyph-level recording in either public mode', () => {
      defineTypedFixtures();
      const preserved = new BlissSVGBuilder('ALGL').toJSON({ preserve: true }).groups[0].glyphs[0];
      expect(Object.hasOwn(preserved, '_aliasCodeName')).toBe(false);
      const plain = new BlissSVGBuilder('ALGL').toJSON().groups[0].glyphs[0];
      expect(Object.hasOwn(plain, '_aliasCodeName')).toBe(false);
      // hand-authored recordings must not pass through public output either
      const handAuthored = new BlissSVGBuilder({
        groups: [{ glyphs: [{ _aliasCodeName: 'MYSH2', parts: [{ codeName: 'C8' }] }] }],
      }).toJSON().groups[0].glyphs[0];
      expect(Object.hasOwn(handAuthored, '_aliasCodeName')).toBe(false);
    });

    it('keeps deep output raw so the delta pipeline sees the typed target', () => {
      defineTypedFixtures();
      // pins the deep/public restore split: deep keeps the resolved typed
      // name plus the recording (the string's preserve writer reads the glyph
      // against the typed definition), public restores the name
      const deep = new BlissSVGBuilder('ALGL').toJSON({ preserve: true, deep: true }).groups[0].glyphs[0];
      expect(deep.codeName).toBe('MYGL1');
      expect(deep._aliasCodeName).toBe('ALGL');
    });

    it('reconstructs from preserve toJSON with identical render and stable emission', () => {
      defineTypedFixtures();
      defineAndTrack({ MYSHOP: { type: 'shape', codeString: '[color=red]>C8' } });
      defineAndTrack({ ALSHOP: { codeString: 'MYSHOP' } });
      for (const code of ['MYSH2', 'ALGL', 'MYSHOP', 'ALSHOP']) {
        const b = new BlissSVGBuilder(code);
        const rebuilt = new BlissSVGBuilder(b.toJSON({ preserve: true }));
        expect(rebuilt.svgCode).toBe(b.svgCode);
        expect(rebuilt.toString({ preserve: true })).toBe(code);
      }
    });

    it('keeps the name for object input naming the code, byte-equal to the DSL form', () => {
      defineTypedFixtures();
      const shape = new BlissSVGBuilder({
        groups: [{ glyphs: [{ codeName: 'MYSH2', parts: [{ codeName: 'C8' }, { codeName: 'C2', x: 3, y: 3 }] }] }],
      });
      expect(shape.toString({ preserve: true }))
        .toBe(new BlissSVGBuilder('MYSH2').toString({ preserve: true }));
      const alias = new BlissSVGBuilder({
        groups: [{ glyphs: [{ codeName: 'ALGL', parts: [{ codeName: 'C8' }] }] }],
      });
      expect(alias.toString({ preserve: true })).toBe('ALGL');
    });
  });

  describe('when preserved names flow through mutation and merge', () => {
    it('survives an unrelated mutation rebuild', () => {
      defineTypedFixtures();
      const b = new BlissSVGBuilder('ALGL');
      b.addGroup('B208');
      expect(b.toString({ preserve: true })).toBe('ALGL//B208');
    });

    it('survives merge into another builder', () => {
      defineTypedFixtures();
      const target = new BlissSVGBuilder('B208');
      target.merge(new BlissSVGBuilder('MYSH2'));
      expect(target.toString({ preserve: true })).toBe('B208//MYSH2');
      const target2 = new BlissSVGBuilder('B208');
      target2.merge(new BlissSVGBuilder('ALGL'));
      expect(target2.toString({ preserve: true })).toBe('B208//ALGL');
      defineAndTrack({ AL2GL: { codeString: 'ALGL' } });
      const target3 = new BlissSVGBuilder('B208');
      target3.merge(new BlissSVGBuilder('AL2GL'));
      expect(target3.toString({ preserve: true })).toBe('B208//AL2GL');
    });
  });

  describe('when built-ins and letter aliases stay untouched', () => {
    it('keeps built-in composite-shape emission unchanged', () => {
      expect(new BlissSVGBuilder('RA8NW').toString({ preserve: true })).toBe('RA8NW');
      expect(new BlissSVGBuilder('RA8NW').toString()).toBe('RA8NW');
    });

    it('keeps a bare alias to a built-in composite shape on the part channel', () => {
      defineAndTrack({ ALRA: { codeString: 'RA8NW' } });
      expect(new BlissSVGBuilder('ALRA').toString({ preserve: true })).toBe('ALRA');
      expect(new BlissSVGBuilder('ALRA:2,3').toString({ preserve: true })).toBe('ALRA:2,3');
    });

    it('keeps letter-alias emission unchanged', () => {
      const b = new BlissSVGBuilder('B29');
      expect(b.toString()).toBe('!a!');
      expect(b.toString({ preserve: true })).toBe('B29');
    });
  });
});
