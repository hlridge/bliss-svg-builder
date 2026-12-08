import { describe, it, expect, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins the toJSON() output shape and related parsed-tree invariants. Treats
 * the parsed tree (groups, glyphs, parts) as the load-bearing snapshot of
 * what the builder understood from its input.
 *
 * Covers:
 * - Top-level shape: groups, glyphs, parts, options, text labels, space groups.
 * - Part-level fields: codeName (user-level B-code identity), x, y, isIndicator
 *   and width (indicator parts only), options.
 * - Default output omits definition-derived metadata (glyph isBlissGlyph/
 *   isExternalGlyph/char/kerningRules and part anchorOffsetX/Y); it is fully
 *   re-derived from the code on reconstruction, so object round-trips render
 *   identically and external-glyph navigation/spacing survives. { deep: true }
 *   retains the metadata for toString()/merge().
 * - Boolean option values (grid/center/error-placeholder) round-trip as booleans.
 * - Default toJSON() strips nested parts; { deep: true } preserves them.
 * - Constructor accepts a string or a toJSON() object as input.
 * - JSON input with unknown or unresolvable codeName produces a UNKNOWN_CODE
 *   warning, not a crash.
 * - Structural consistency: unpositioned codes and codes with explicit (0,0)
 *   positions produce equivalent parsed trees and identical SVG.
 * - Parsed-tree width invariants for /, //, ///, //// and explicit TSP/QSP
 *   space variants (kept here as a structural parsed-tree invariant adjacent
 *   to the JSON-shape pins, rather than split into the spacing file — decided
 *   best-fit, low-stakes scope-stretch).
 *
 * Does NOT cover:
 * - Round-trip identity through toJSON (parse → toJSON → reconstruct →
 *   identical SVG); see `BlissSVGBuilder.round-trip.test.js`.
 * - toString() serialization; see `BlissSVGBuilder.string-output.test.js`.
 * - Element keys (auto/user-assigned, lookup, key/id separation); see
 *   `BlissSVGBuilder.element-keys.test.js`.
 */
describe('BlissSVGBuilder JSON output', () => {

  const customCodes = [];
  afterEach(() => {
    for (const code of customCodes) {
      try { BlissSVGBuilder.removeDefinition(code); } catch {}
    }
    customCodes.length = 0;
  });

  describe('when reading the top-level toJSON shape', () => {
    it('outputs groups/glyphs structure, not decomposed shapes', () => {
      const json = new BlissSVGBuilder('B291//B292').toJSON();
      expect(json).toHaveProperty('groups');
      expect(json.groups.length).toBeGreaterThanOrEqual(1);
      expect(json.groups[0]).toHaveProperty('glyphs');
    });

    it('preserves glyph codes at the character level', () => {
      const json = new BlissSVGBuilder('B291/B292').toJSON();
      const glyphs = json.groups[0].glyphs;
      const codes = glyphs.map(g => g.codeName);
      expect(codes).toContain('B291');
      expect(codes).toContain('B292');
    });

    it('preserves global options', () => {
      const json = new BlissSVGBuilder('[color=red]||B291').toJSON();
      expect(json.options).toBeDefined();
      expect(json.options.color).toBe('red');
    });

    it('preserves group-level options', () => {
      const json = new BlissSVGBuilder('[color=blue]|B291//B292').toJSON();
      const firstGroup = json.groups[0];
      expect(firstGroup.options).toBeDefined();
      expect(firstGroup.options.color).toBe('blue');
    });

    it('preserves a caption block as the caption option of its word', () => {
      const json = new BlissSVGBuilder('B291{hello}').toJSON();
      expect(json.groups[0].options).toEqual({ caption: 'hello' });
      expect(json.groups[0].text).toBeUndefined();
    });

    it('preserves space groups (// separator)', () => {
      const json = new BlissSVGBuilder('B291//B292').toJSON();
      expect(json.groups.length).toBe(3);
    });
  });

  describe('when parsing / and // space variants to space groups', () => {
    it('// stores as a space group with TSP', () => {
      const raw = new BlissSVGBuilder('B291//B292').toJSON();
      expect(raw.groups.length).toBe(3);
      expect(raw.groups[1].glyphs[0].parts[0].codeName).toBe('TSP');
    });

    it('/// stores as a space group with two TSPs', () => {
      const raw = new BlissSVGBuilder('B291///B292').toJSON();
      const spaceParts = raw.groups[1].glyphs.flatMap(g => g.parts);
      const tspCount = spaceParts.filter(p => p.codeName === 'TSP').length;
      expect(tspCount).toBe(2);
    });

    it('// produces wider output than single glyph', () => {
      const single = new BlissSVGBuilder('B291').elements.width;
      const withSpace = new BlissSVGBuilder('B291//B292').elements.width;
      expect(withSpace).toBeGreaterThan(single);
    });

    it('/// produces wider space than //', () => {
      const doubleSpace = new BlissSVGBuilder('B291//B292').elements.width;
      const tripleSpace = new BlissSVGBuilder('B291///B292').elements.width;
      expect(tripleSpace).toBeGreaterThan(doubleSpace);
    });

    it('//// produces wider space than ///', () => {
      const tripleSpace = new BlissSVGBuilder('B291///B292').elements.width;
      const quadSpace = new BlissSVGBuilder('B291////B292').elements.width;
      expect(quadSpace).toBeGreaterThan(tripleSpace);
    });

    it('explicit /TSP/ preserves TSP in parsed structure', () => {
      const raw = new BlissSVGBuilder('B291/TSP/B292').toJSON();
      const spaceGroup = raw.groups[1];
      expect(spaceGroup.glyphs[0].parts[0].codeName).toBe('TSP');
    });

    it('explicit /QSP/ preserves QSP in parsed structure', () => {
      const raw = new BlissSVGBuilder('B291/QSP/B292').toJSON();
      const spaceGroup = raw.groups[1];
      expect(spaceGroup.glyphs[0].parts[0].codeName).toBe('QSP');
    });

    it('explicit TSP and QSP produce different widths', () => {
      const tsp = new BlissSVGBuilder('B291/TSP/B292').elements.width;
      const qsp = new BlissSVGBuilder('B291/QSP/B292').elements.width;
      expect(tsp).not.toBe(qsp);
    });
  });

  describe('when reading toJSON parts (default mode)', () => {
    it('returns the raw parsed input structure', () => {
      const raw = new BlissSVGBuilder('B291').toJSON();
      expect(raw).toHaveProperty('groups');
    });

    it('preserves exact input structure for compositions', () => {
      const raw = new BlissSVGBuilder('H;E:10,0;B313:20,0/B313').toJSON();
      const firstGlyph = raw.groups[0].glyphs[0];
      // Should have 3 parts (H, E, B313); not collapsed
      expect(firstGlyph.parts.length).toBe(3);
    });

    it('preserves codeName on parts', () => {
      const json = new BlissSVGBuilder('H;E:10,0;B313:20,0').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      expect(parts[0].codeName).toBe('H');
      expect(parts[1].codeName).toBe('E');
      expect(parts[2].codeName).toBe('B313');
    });

    it('preserves x,y on parts', () => {
      const json = new BlissSVGBuilder('H;E:10,0;B313:20,0').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      expect(parts[1].x).toBe(10);
      expect(parts[1].y).toBe(0);
      expect(parts[2].x).toBe(20);
      expect(parts[2].y).toBe(0);
    });

    it('preserves isIndicator and width on indicator parts', () => {
      const json = new BlissSVGBuilder('B291;B86').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      const indicator = parts.find(p => p.isIndicator);
      expect(indicator).toBeDefined();
      expect(indicator.codeName).toBe('B86');
      expect(indicator.width).toBeDefined();
    });

    it('preserves options on parts', () => {
      const json = new BlissSVGBuilder('[color=red]>H;E:10,0').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      // The part-level option should be preserved
      const partWithOpts = parts.find(p => p.options?.color === 'red');
      expect(partWithOpts).toBeDefined();
    });

    it('part codeName reflects user-level B-code, not internal expansion', () => {
      // Standalone B291 has codeString "S8:0,8"; expand() substitutes this,
      // so the PART currently shows codeName "S8". It should show "B291".
      const json = new BlissSVGBuilder('B291').toJSON();
      const part = json.groups[0].glyphs[0].parts[0];
      expect(part.codeName).toBe('B291');
    });

    it('each glyph part reflects its own B-code in multi-glyph words', () => {
      // B335 is single-part (LARR8E:0,10), so wrapping applies to both glyphs
      const json = new BlissSVGBuilder('B291/B335').toJSON();
      const g1part = json.groups[0].glyphs[0].parts[0];
      const g2part = json.groups[0].glyphs[1].parts[0];
      expect(g1part.codeName).toBe('B291');
      expect(g2part.codeName).toBe('B335');
    });

    it('composite glyph parts already preserve their codeNames', () => {
      // B291;B86: parseParts handles this correctly today (guard test)
      const json = new BlissSVGBuilder('B291;B86').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      expect(parts[0].codeName).toBe('B291');
      expect(parts[1].codeName).toBe('B86');
    });

    it('direct shape code stays as written', () => {
      // User wrote "S8:0,8" directly; codeName should remain S8
      const json = new BlissSVGBuilder('S8:0,8').toJSON();
      const part = json.groups[0].glyphs[0].parts[0];
      expect(part.codeName).toBe('S8');
    });

    it('typed glyph decomposes in toJSON', () => {
      // type: 'glyph' codes decompose to their underlying built-in code
      customCodes.push('LOVE');
      BlissSVGBuilder.define({'LOVE': { type: 'glyph', codeString: 'B431' }});
      const json = new BlissSVGBuilder('LOVE').toJSON();
      expect(json.groups[0].glyphs[0].codeName).toBe('B431');
    });
  });

  describe('when reading toJSON with { deep: true }', () => {
    it('positioned B-code keeps user position on outer, definition position on inner', () => {
      // B291:2,2 means B291 at user position (2,2). Internally, B291 expands
      // to S8:0,8. The (0,8) is S8's position within B291's composition,
      // separate from the user's (2,2).
      const json = new BlissSVGBuilder('B291:2,2').toJSON({ deep: true });
      const part = json.groups[0].glyphs[0].parts[0];
      expect(part.codeName).toBe('B291');
      expect(part.x).toBe(2);
      expect(part.y).toBe(2);
      expect(part.parts[0].codeName).toBe('S8');
      expect(part.parts[0].x).toBe(0);
      expect(part.parts[0].y).toBe(8);
    });

    it('B-code with position matching definition does not conflate levels', () => {
      // B291:0,8: user position (0,8) happens to match S8's internal (0,8).
      // They must remain on separate levels, not be merged or deleted.
      const json = new BlissSVGBuilder('B291:0,8').toJSON({ deep: true });
      const part = json.groups[0].glyphs[0].parts[0];
      expect(part.codeName).toBe('B291');
      expect(part.x).toBe(0);
      expect(part.y).toBe(8);
      expect(part.parts[0].codeName).toBe('S8');
      expect(part.parts[0].x).toBe(0);
      expect(part.parts[0].y).toBe(8);
    });

    it('deep: true preserves nested parts', () => {
      const json = new BlissSVGBuilder('B313').toJSON({ deep: true });
      const part = json.groups[0].glyphs[0].parts[0];
      expect(part.parts).toBeDefined();
      expect(part.parts.length).toBeGreaterThan(0);
    });
  });

  describe('when default toJSON strips nested parts', () => {
    it('does not include nested parts for composite codes', () => {
      const json = new BlissSVGBuilder('B291').toJSON();
      const part = json.groups[0].glyphs[0].parts[0];
      expect(part.codeName).toBe('B291');
      expect(part.parts).toBeUndefined();
    });

    it('does not include nested parts for multi-part compositions', () => {
      const json = new BlissSVGBuilder('H;E:10,0;B313:20,0').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      expect(parts.length).toBe(3);
      for (const part of parts) {
        expect(part.parts).toBeUndefined();
      }
    });

    it('preserves codeName, x, y on stripped parts', () => {
      const json = new BlissSVGBuilder('H;E:10,0;B313:20,0').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      expect(parts[0].codeName).toBe('H');
      expect(parts[1].codeName).toBe('E');
      expect(parts[1].x).toBe(10);
      expect(parts[1].y).toBe(0);
      expect(parts[2].codeName).toBe('B313');
    });

    it('preserves isIndicator and width on stripped indicator parts', () => {
      const json = new BlissSVGBuilder('B291;B86').toJSON();
      const parts = json.groups[0].glyphs[0].parts;
      const indicator = parts.find(p => p.isIndicator);
      expect(indicator).toBeDefined();
      expect(indicator.codeName).toBe('B86');
      expect(indicator.width).toBeDefined();
    });

    it('default toJSON strips nested parts', () => {
      const json = new BlissSVGBuilder('B313').toJSON();
      const part = json.groups[0].glyphs[0].parts[0];
      expect(part.parts).toBeUndefined();
    });
  });

  describe('when default toJSON omits definition-derived metadata', () => {
    it('drops glyph isBlissGlyph, isExternalGlyph, char, and kerningRules', () => {
      const glyph = new BlissSVGBuilder('Xa').toJSON().groups[0].glyphs[0];

      expect(glyph.isExternalGlyph).toBeUndefined();
      expect(glyph.isBlissGlyph).toBeUndefined();
      expect(glyph.char).toBeUndefined();
      expect(glyph.kerningRules).toBeUndefined();
      // a letter has no code name: its part holds the letter
      expect(glyph.codeName).toBeUndefined();
      expect(glyph.parts).toEqual([{ text: 'a' }]);
    });

    it('drops glyph shrinksPrecedingWordSpace for punctuation glyphs', () => {
      // regression: 2026-07-22 chunk-3 review M1: B1-B7 glyphs leaked the flag
      // into default output; it is definition-derived and re-derived on
      // reconstruction like the rest of the metadata in this describe.
      const orig = new BlissSVGBuilder('B291//B5');
      const glyph = orig.toJSON().groups.at(-1).glyphs[0];

      expect(glyph.codeName).toBe('B5');
      expect(glyph.shrinksPrecedingWordSpace).toBeUndefined();
      expect(new BlissSVGBuilder(orig.toJSON()).svgCode).toBe(orig.svgCode);
    });

    it('drops glyph-level isIndicator for a standalone custom compound indicator', () => {
      BlissSVGBuilder.define({ COMPIND: { type: 'glyph', isIndicator: true, codeString: 'B97;B99:3,0' } });
      customCodes.push('COMPIND');
      const orig = new BlissSVGBuilder('COMPIND');
      const glyph = orig.toJSON().groups[0].glyphs[0];

      expect(glyph.isIndicator).toBeUndefined();
      // part-level isIndicator/width are the documented deliberate keeps
      expect(glyph.parts.every(p => p.isIndicator === true)).toBe(true);
      expect(new BlissSVGBuilder(orig.toJSON()).svgCode).toBe(orig.svgCode);
    });

    it('retains shrinksPrecedingWordSpace and glyph isIndicator under deep mode', () => {
      BlissSVGBuilder.define({ COMPIND2: { type: 'glyph', isIndicator: true, codeString: 'B97;B99:3,0' } });
      customCodes.push('COMPIND2');
      const punct = new BlissSVGBuilder('B291//B5').toJSON({ deep: true }).groups.at(-1).glyphs[0];
      const compound = new BlissSVGBuilder('COMPIND2').toJSON({ deep: true }).groups[0].glyphs[0];

      expect(punct.shrinksPrecedingWordSpace).toBe(true);
      expect(compound.isIndicator).toBe(true);
    });

    it('drops anchorOffsetX and anchorOffsetY from parts', () => {
      // B109 carries a nonzero anchorOffsetX in its definition
      const part = new BlissSVGBuilder('B109;B99').toJSON().groups[0].glyphs[0].parts[0];

      expect(part.codeName).toBe('B109');
      expect(part.anchorOffsetX).toBeUndefined();
      expect(part.anchorOffsetY).toBeUndefined();
    });

    it('retains the metadata under deep mode', () => {
      const glyph = new BlissSVGBuilder('Xa').toJSON({ deep: true }).groups[0].glyphs[0];

      expect(glyph.isExternalGlyph).toBe(true);
      expect(glyph.char).toBe('a');
      expect(glyph.parts[0]).toBeDefined();
    });

    it('re-derives glyph metadata on reconstruction so navigation survives', () => {
      // char/isExternalGlyph are dropped from output but re-derived from the
      // code on reconstruction, so the navigation getters still report them.
      const rebuilt = new BlissSVGBuilder(new BlissSVGBuilder('Xα').toJSON());

      expect(rebuilt.glyph(0).char).toBe('α');
      expect(rebuilt.glyph(0).isExternalGlyph).toBe(true);
    });

    it('round-trips adjacent external glyph spacing through default output', () => {
      // isExternalGlyph drives inter-external-glyph spacing; it is re-derived on
      // reconstruction, so an object round-trip renders identically
      // (regression: stripping it without re-derivation widened the output).
      const orig = new BlissSVGBuilder('Xa/Xb/Xc');
      const rebuilt = new BlissSVGBuilder(orig.toJSON());

      expect(rebuilt.svgCode).toBe(orig.svgCode);
    });

    it('round-trips multi-character text-fallback spacing', () => {
      const orig = new BlissSVGBuilder('Xhello');
      const rebuilt = new BlissSVGBuilder(orig.toJSON());

      expect(rebuilt.svgCode).toBe(orig.svgCode);
    });
  });

  describe('when serializing boolean option values', () => {
    it('keeps boolean option values as booleans, not strings', () => {
      const json = new BlissSVGBuilder('[grid;center]||B291').toJSON();

      expect(json.options.grid).toBe(true);
      expect(json.options.center).toBe(true);
    });
  });

  describe('when accepting different kinds of constructor input', () => {
    it('accepts a string', () => {
      const builder = new BlissSVGBuilder('B291');
      expect(builder.svgCode).toContain('<svg');
    });

    it('accepts an object (JSON)', () => {
      const json = new BlissSVGBuilder('B291').toJSON();
      const builder = new BlissSVGBuilder(json);
      expect(builder.svgCode).toContain('<svg');
    });

    it('accepts JSON with options parameter', () => {
      const json = new BlissSVGBuilder('B291').toJSON();
      const builder = new BlissSVGBuilder(json, { overrides: { color: 'green' } });
      expect(builder.svgCode).toContain('green');
    });
  });

  describe('when the input produced a parse warning', () => {
    it('does not leak the internal _parseWarnings array into toJSON', () => {
      // regression: chunk-2 external review F1. _parseWarnings is an internal
      // record consumed to repopulate `warnings`, never public composition data
      // (absent from the BlissJSON type). A misplaced head marker (^ before the
      // indicator) is a general parse warning, so this pins the leak fix beyond
      // the ;; case that surfaced it.
      const json = new BlissSVGBuilder('B291^;B81').toJSON();
      expect('_parseWarnings' in json).toBe(false);
    });

    it('does not re-warn when a normalized JSON is rebuilt', () => {
      // the offending token is resolved at the first parse, so the clean
      // composition data must not re-emit the warning on reconstruction.
      const b = new BlissSVGBuilder('B291^;B81');
      expect(b.warnings.length).toBeGreaterThan(0);
      const rebuilt = new BlissSVGBuilder(b.toJSON());
      expect(rebuilt.warnings).toEqual([]);
    });
  });

  describe('when handling unknown or unresolvable codes in JSON input', () => {
    it('unknown codeName in JSON input produces warning, not crash', () => {
      const json = {
        groups: [{ glyphs: [{ parts: [{ codeName: 'NONEXISTENT' }] }] }],
        options: {}
      };
      const builder = new BlissSVGBuilder(json);
      expect(builder.warnings.length).toBeGreaterThan(0);
      expect(builder.warnings[0].code).toBe('UNKNOWN_CODE');
    });

    it('code referencing unknown target produces warning', () => {
      // LOOP_A references LOOP_B which doesn't exist
      customCodes.push('LOOP_A');
      BlissSVGBuilder.define({
        LOOP_A: { type: 'shape', codeString: 'LOOP_B:0,0' },
      });
      const json = {
        groups: [{ glyphs: [{ parts: [{ codeName: 'LOOP_A' }] }] }],
        options: {}
      };
      const builder = new BlissSVGBuilder(json);
      expect(builder.warnings.some(w => w.source === 'LOOP_B')).toBe(true);
    });
  });

  describe('when comparing parsed-tree consistency between unpositioned and explicit zero-position inputs', () => {
    it('B291 and B291:0,0 produce structurally similar deep trees', () => {
      const json1 = new BlissSVGBuilder('B291').toJSON({ deep: true });
      const json2 = new BlissSVGBuilder('B291:0,0').toJSON({ deep: true });
      const part1 = json1.groups[0].glyphs[0].parts[0];
      const part2 = json2.groups[0].glyphs[0].parts[0];
      expect(part1.codeName).toBe('B291');
      expect(part2.codeName).toBe('B291');
      expect(part1.parts).toBeDefined();
      expect(part1.parts[0].codeName).toBe('S8');
      expect(part2.parts).toBeDefined();
      expect(part2.parts[0].codeName).toBe('S8');
    });

    it('B339 and B339:0,0 produce structurally similar deep trees', () => {
      const json1 = new BlissSVGBuilder('B339').toJSON({ deep: true });
      const json2 = new BlissSVGBuilder('B339:0,0').toJSON({ deep: true });
      const part1 = json1.groups[0].glyphs[0].parts[0];
      const part2 = json2.groups[0].glyphs[0].parts[0];
      expect(part1.codeName).toBe('B339');
      expect(part2.codeName).toBe('B339');
      expect(part1.parts).toBeDefined();
      expect(part2.parts).toBeDefined();
    });

    it('B29 (a name for the letter a) and B29:0,0 produce similar trees', () => {
      const json1 = new BlissSVGBuilder('B29').toJSON({ deep: true });
      const json2 = new BlissSVGBuilder('B29:0,0').toJSON({ deep: true });
      const part1 = json1.groups[0].glyphs[0].parts[0];
      const part2 = json2.groups[0].glyphs[0].parts[0];
      // B29 is a bare name (not builtIn) for the text of the letter a
      expect(part1.text).toBe('a');
      expect(part2.text).toBe('a');
    });

    it('B291 renders identically to B291:0,0', () => {
      expect(new BlissSVGBuilder('B291').svgCode)
        .toBe(new BlissSVGBuilder('B291:0,0').svgCode);
    });

    it('B339 renders identically to B339:0,0', () => {
      expect(new BlissSVGBuilder('B339').svgCode)
        .toBe(new BlissSVGBuilder('B339:0,0').svgCode);
    });
  });
});
