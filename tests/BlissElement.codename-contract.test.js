import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';
import { BlissElement } from '../src/lib/bliss-element.js';
import { BlissParser } from '../src/lib/bliss-parser.js';

/**
 * Pins the snapshot-side `codeName`/`char` contract for BlissElement
 * inputs across glyph types (Bliss, external-glyph text-fallback,
 * shape) and across construction surfaces (BlissSVGBuilder string
 * input, BlissSVGBuilder JSON input, parser-driven direct BlissElement,
 * raw-object direct BlissElement). A letter written as an X code is the
 * text it spells: it reports no `codeName` at glyph or part level, its
 * letter is `char`, and its part holds the letter in `toJSON()`. The
 * `XTXT_` token must not leak through any public surface (`toString`,
 * `toJSON`, `snapshot`), and JSON / string round-trips draw the same.
 * Legacy data written before the cleanup (raw `XTXT_` form) still
 * routes correctly for back-compat, whether arriving via JSON to
 * BlissSVGBuilder or via raw object to BlissElement directly.
 *
 * Covers:
 * - Glyph-level `codeName`/`char` for single-char text-fallback (`Xα`).
 * - Glyph-level emptiness for multi-char text-fallback (`Xhαllo`),
 *   reflecting "text, not a glyph".
 * - Part-level `codeName` is empty for a letter written as an X code.
 * - `XTXT_` non-leak through `toString()`, `toJSON()` (deep
 *   stringification), and the snapshot tree (recursive walk).
 * - Round-trips through `toString()` and `toJSON()` report the same
 *   letter and yield identical `svgCode`.
 * - Legacy JSON with raw `XTXT_*` form normalizes back to user-written
 *   form on rebuild.
 * - Direct BlissElement construction (parser-driven and raw-object):
 *   codeName surfaces the B-code on a Bliss glyph and an empty string
 *   on a letter and on a shape glyph; legacy raw-object input with
 *   `XTXT_*` glyphCode / part codeName normalizes to user-written form
 *   and the part is marked a shape.
 *
 * Does NOT cover:
 * - The level/flag taxonomy, see `BlissElement.taxonomy.test.js`.
 * - The handle-side mirror of these contracts, see
 *   `ElementHandle.taxonomy.test.js`.
 * - Rendering-side fallback layout, see
 *   `BlissSVGBuilder.text-fallback.test.js`.
 */
describe('BlissElement snapshot codeName contract', () => {
  describe('when probing codeName for text-fallback glyphs at glyph level', () => {
    it('reports no codeName on a single-char text-fallback glyph (Xα), whose letter is its char', () => {
      const b = new BlissSVGBuilder('Xα');
      const glyph = b.elements.children[0].children.find(c => c.level === 2);
      expect(glyph.isGlyph).toBe(true);
      expect(glyph.isExternalGlyph).toBe(true);
      expect(glyph.codeName).toBe('');
      expect(glyph.char).toBe('α');
    });

    it('reports no codeName on any letter of a multi-char text-fallback run (Xhαllo), each letter its own char', () => {
      const b = new BlissSVGBuilder('Xhαllo');
      const glyphs = b.elements.children[0].children.filter(c => c.level === 2);
      expect(glyphs.map(g => g.isGlyph)).toEqual([true, true, true, true, true]);
      expect(glyphs.map(g => g.isExternalGlyph)).toEqual([true, true, true, true, true]);
      expect(glyphs.map(g => g.codeName)).toEqual(['', '', '', '', '']);
      expect(glyphs.map(g => g.char)).toEqual(['h', 'α', 'l', 'l', 'o']);
    });
  });

  describe('when probing codeName for text-fallback glyphs at part level', () => {
    it('reports no codeName on the part of a single letter (Xα), neither the X code nor a routing key', () => {
      const b = new BlissSVGBuilder('Xα');
      const glyph = b.elements.children[0].children.find(c => c.level === 2);
      const part = glyph.children[0];
      expect(part.isPart).toBe(true);
      expect(part.codeName).toBe('');
    });

    it('reports no codeName on the part of a multi-char run (Xhαllo), neither the X code nor a routing key', () => {
      const b = new BlissSVGBuilder('Xhαllo');
      const glyph = b.elements.children[0].children.find(c => c.level === 2);
      const part = glyph.children[0];
      expect(part.isPart).toBe(true);
      expect(part.codeName).toBe('');
    });
  });

  describe('when constructing a BlissElement directly', () => {
    it('surfaces the B-code on a Bliss glyph, and an empty codeName on a letter and on a shape glyph', () => {
      const element = new BlissElement(BlissParser.parse('B291/Xα/HL2'));
      const [blissGlyph, fallbackGlyph, shapeGlyph] = element.children[0].children;

      expect(blissGlyph.codeName).toBe('B291');
      expect(fallbackGlyph.codeName).toBe('');
      expect(fallbackGlyph.char).toBe('α');
      expect(shapeGlyph.codeName).toBe('');
      // α has no letter shape: its box, and no text element
      expect(element.getSvgContent()).toContain('h2v4h-2z');
      expect(element.getSvgContent()).not.toContain('<text');
    });

    it('refuses raw-object input named by the old internal key XTXT_, which names no code', () => {
      // note: the key once made a text glyph here; it is a code name like any
      // other now, and a part no definition draws cannot be constructed
      expect(() => new BlissElement({
        groups: [{
          glyphs: [{
            glyphCode: 'XTXT_α',
            parts: [{ codeName: 'XTXT_α' }]
          }]
        }]
      })).toThrow('Unable to create Bliss element: XTXT_α');
    });
  });

  describe('when serializing text-fallback inputs through any public surface', () => {
    // Inputs that internally generate XTXT_ routing keys.
    const cases = [
      'Xα',           // single Greek
      'Xhαllo',       // mixed multi-char with non-ASCII
      'Xéllo',        // mixed multi-char (é falls back depending on alphabet)
      'B313/Xα',      // mixed B-code + fallback
      'B313/Xα/B81',  // sandwiched
    ];

    for (const input of cases) {
      describe(`given input "${input}"`, () => {
        it('emits no XTXT_ marker in toString() output', () => {
          const out = new BlissSVGBuilder(input).toString();
          expect(out).not.toContain('XTXT_');
        });

        it('emits no XTXT_ marker in toJSON() output (deep stringification check)', () => {
          const json = new BlissSVGBuilder(input).toJSON();
          expect(JSON.stringify(json)).not.toContain('XTXT_');
        });

        it('emits no XTXT_ marker in any codeName or char field of the snapshot tree', () => {
          const root = new BlissSVGBuilder(input).snapshot();
          const visit = (node) => {
            expect(node.codeName ?? '').not.toContain('XTXT_');
            expect(node.char ?? '').not.toContain('XTXT_');
            for (const c of node.children ?? []) visit(c);
          };
          visit(root);
        });
      });
    }
  });

  describe('when round-tripping text-fallback through toJSON or toString', () => {
    it('writes single-char fallback Xα as its letter in toJSON parts[0], with no codeName', () => {
      const json = new BlissSVGBuilder('Xα').toJSON();
      expect(json.groups[0].glyphs[0].parts[0]).toEqual({ text: 'α' });
    });

    it('writes multi-char fallback Xhαllo as one glyph a letter in toJSON, each part its letter with no codeName', () => {
      const json = new BlissSVGBuilder('Xhαllo').toJSON();
      expect(json.groups[0].glyphs.map(g => g.parts)).toEqual([
        [{ text: 'h' }], [{ text: 'α' }], [{ text: 'l' }], [{ text: 'l' }], [{ text: 'o' }],
      ]);
    });

    it('roundtrips a JSON object input back to the same letter and svgCode', () => {
      const original = new BlissSVGBuilder('Xα');
      const rebuilt = new BlissSVGBuilder(original.toJSON());
      expect(rebuilt.glyph(0).codeName).toBe('');
      expect(rebuilt.glyph(0).part(0).codeName).toBe('');
      expect(rebuilt.glyph(0).char).toBe('α');
      expect(rebuilt.svgCode).toBe(original.svgCode);
    });

    it('roundtrips a string input back to the same letter and svgCode', () => {
      const original = new BlissSVGBuilder('Xα');
      const rebuilt = new BlissSVGBuilder(original.toString());
      expect(rebuilt.glyph(0).codeName).toBe('');
      expect(rebuilt.glyph(0).part(0).codeName).toBe('');
      expect(rebuilt.glyph(0).char).toBe('α');
      expect(rebuilt.svgCode).toBe(original.svgCode);
    });

    it('reads JSON holding the raw XTXT_ form as a code that is not defined', () => {
      // note: only builds older than the first stable release wrote 'XTXT_α'
      // into a save; no stable release did, so the key is not read back as
      // the letter it once named.
      const legacy = {
        groups: [{ glyphs: [{ codeName: 'XTXT_α', parts: [{ codeName: 'XTXT_α' }] }] }],
        options: {},
      };
      const b = new BlissSVGBuilder(legacy);
      expect(b.warnings.map(({ code, source }) => [code, source])).toEqual([['UNKNOWN_CODE', 'XTXT_α']]);
      expect(b.glyph(0).codeName).toBe('XTXT_α');
      expect(b.glyph(0).part(0).codeName).toBe('XTXT_α');
      expect(b.svgCode).not.toBe(new BlissSVGBuilder('Xα').svgCode);
    });
  });
});
