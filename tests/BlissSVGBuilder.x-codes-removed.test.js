import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that an X code is a spelling and nothing else: past the places that
 * read an X run as its inline text, the library knows no X code. No X name is
 * a definition, and the old internal key `XTXT_` is a code name like any
 * other, so wherever it is not defined it is an unknown code.
 *
 * Covers:
 * - The definition registry: `getDefinition()`, `isDefined()`,
 *   `listDefinitions()`, `removeDefinition()` and `patchDefinition()` find no
 *   X name.
 * - The key `XTXT_` written in a string, alone and decorated, in a part slot
 *   and beside a letter: reported, saved and drawn as any unknown code in the
 *   same place is.
 * - The key in a composition object, in `addGlyph()` and `addPart()`, and in
 *   the code string of a definition: the same.
 * - A definition named with the key being reached by its name.
 * - An X code where no text opens. In a `;;` list: an unknown code, in what
 *   is drawn, reported and held. Behind a `!` that closes nowhere: no code at
 *   all, reported and dropped with its character from the picture and from
 *   every save, so each save reloads to the picture it was made from.
 *
 * Does NOT cover:
 * - X strings still being read, each as its text, see
 *   `BlissSVGBuilder.x-written-strings.test.js`,
 *   `BlissSVGBuilder.x-object-input.test.js`,
 *   `BlissSVGBuilder.x-stored-definitions.test.js` and
 *   `BlissSVGBuilder.letter-spellings.test.js`.
 * - The names an X run is written by staying refused as definition names,
 *   see `BlissSVGBuilder.x-stored-definitions.test.js`.
 * - Which source files may still name an X code, see the source gate.
 *
 * Each unknown-code row is held to a twin: the same input with a name no
 * reader ever knew (`QTXT_hi` for `XTXT_hi`, `Qa` for `Xa`), compared in
 * everything a builder reports once the twin's name is spelled back.
 */

// Every name a snapshot reports that starts with the key, with its level.
const keyNamesIn = (node) => [[node.level, node.codeName], ...(node.children ?? []).flatMap(keyNamesIn)]
  .filter(([, name]) => name?.startsWith('XTXT_'));

// What a builder draws, saves and reports.
const shown = (builder) => ({
  svg: builder.svgCode,
  string: builder.toString(),
  preserveString: builder.toString({ preserve: true }),
  json: builder.toJSON(),
  preserveJson: builder.toJSON({ preserve: true }),
  warnings: builder.warnings,
});

// A twin's report with its stand-in name spelled as the name it stands in for.
const spelledBack = (report, standIn, name) => JSON.parse(JSON.stringify(report).replaceAll(standIn, name));

const asTwin = (value) => JSON.parse(JSON.stringify(value).replaceAll('XTXT_', 'QTXT_'));

const codesAndSources = (builder) => builder.warnings.map(({ code, source }) => [code, source]);

describe('BlissSVGBuilder X codes removed', () => {
  describe('when an X name is asked of the definition registry', () => {
    it.each(['Xa', 'XZ', 'Xλ', 'XKarl'])('answers nothing for %s', (name) => {
      expect(BlissSVGBuilder.getDefinition(name)).toBeNull();
      expect(BlissSVGBuilder.isDefined(name)).toBe(false);
    });

    it('lists no name that starts with X', () => {
      expect(BlissSVGBuilder.listDefinitions().filter((name) => name.startsWith('X'))).toEqual([]);
    });

    it('lists no built-in definition of the external-glyph type', () => {
      expect(BlissSVGBuilder.listDefinitions({ type: 'externalGlyph' })).toEqual([]);
    });

    it('still lists the letter characters, which are written with texts', () => {
      expect(BlissSVGBuilder.listDefinitions()).toEqual(expect.arrayContaining(['B29', 'B80', 'B118', 'B972']));
    });

    it('removes nothing for Xa, as for any name that is not defined', () => {
      expect(BlissSVGBuilder.removeDefinition('Xa')).toBe(false);
    });

    it('refuses to patch Xa as a code that is not defined', () => {
      expect(() => BlissSVGBuilder.patchDefinition('Xa', { defaultOptions: { color: 'red' } }))
        .toThrow('patchDefinition("Xa"): code is not defined.');
    });
  });

  describe('when the old internal key is written in a string', () => {
    it.each([
      ['XTXT_hi', [['UNKNOWN_CODE', 'XTXT_hi']]],
      ['XTXT_a', [['UNKNOWN_CODE', 'XTXT_a']]],
      ['XTXT_λ', [['UNKNOWN_CODE', 'XTXT_λ']]],
      ['B291;XTXT_ab', [['UNKNOWN_CODE', 'XTXT_ab']]],
    ])('reports %s as an unknown code under the name written', (input, expected) => {
      expect(codesAndSources(new BlissSVGBuilder(input))).toEqual(expected);
    });

    it.each([
      'XTXT_hi', 'XTXT_a', 'XTXT_λ', 'XTXT_ab', 'XTXT_aλ', 'XTXT_', 'XTXT_a9', 'XTXT_Anna-Karin',
      'XTXT_a;B86', 'XTXT_ab;B86', 'XTXT_λ;B86', 'B291;XTXT_a', 'B291;XTXT_ab', 'B291;XTXT_λ', 'HL8;XTXT_λ:2,0',
      'Xa/XTXT_λ', 'XTXT_λ/Xa', 'XTXT_a/Xb', '!a!/XTXT_λ', 'B313/XTXT_λ//B291', 'B313/XTXT_hi',
      '[color=red]XTXT_λ', '[color=red]>XTXT_λ', 'XTXT_hi^', 'XTXT_λ:2,3', 'XTXT_λ{hi}', 'XTXT_λ;;B81', 'B313;;XTXT_a',
    ])('reads %s as it reads the same string with a name no reader knew', (input) => {
      const twin = shown(new BlissSVGBuilder(asTwin(input)));

      expect(shown(new BlissSVGBuilder(input))).toEqual(spelledBack(twin, 'QTXT_', 'XTXT_'));
    });

    it('saves XTXT_hi as written, so the save reads back as the same unknown code', () => {
      expect(new BlissSVGBuilder('XTXT_hi').toString()).toBe('XTXT_hi');
    });
  });

  describe('when the old internal key is handed to the API', () => {
    it.each([
      [{ groups: [{ glyphs: [{ parts: [{ codeName: 'XTXT_λ' }] }] }] }],
      [{ groups: [{ glyphs: [{ parts: [{ codeName: 'XTXT_ab' }] }] }] }],
      [{ groups: [{ glyphs: [{ parts: [{ codeName: 'XTXT_a' }] }] }] }],
      [{ groups: [{ glyphs: [{ glyphCode: 'XTXT_λ', parts: [{ codeName: 'XTXT_λ' }] }] }] }],
      [{ groups: [{ glyphs: [{ parts: [{ codeName: 'B291' }, { codeName: 'XTXT_λ' }] }] }] }],
      [{ groups: [{ glyphs: [{ parts: [{ codeName: 'B291' }, { codeName: 'XTXT_ab' }] }] }] }],
      [{ groups: [{ glyphs: [{ parts: [{ codeName: 'XTXT_hi' }], isExternalGlyph: true, char: 'hi' }] }] }],
      [{ groups: [{ glyphs: [{ parts: [{ codeName: 'Xa' }] }, { parts: [{ codeName: 'XTXT_λ' }] }] }] }],
    ])('reads the object %j as it reads the same object with a name no reader knew', (object) => {
      const twin = shown(new BlissSVGBuilder(asTwin(object)));

      expect(shown(new BlissSVGBuilder(structuredClone(object)))).toEqual(spelledBack(twin, 'QTXT_', 'XTXT_'));
    });

    it('reports the part of an object named by the key as an unknown code', () => {
      const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ codeName: 'XTXT_λ' }] }] }] });

      expect(codesAndSources(builder)).toEqual([['UNKNOWN_CODE', 'XTXT_λ']]);
    });

    it.each(['XTXT_λ', 'XTXT_a', 'XTXT_ab', 'XTXT_hi'])('adds %s with addGlyph() as one unknown character', (code) => {
      const twin = new BlissSVGBuilder('B313');
      twin.addGlyph(asTwin(code));
      const builder = new BlissSVGBuilder('B313');
      builder.addGlyph(code);

      expect(shown(builder)).toEqual(spelledBack(shown(twin), 'QTXT_', 'XTXT_'));
      expect(codesAndSources(builder)).toEqual([['UNKNOWN_CODE', code]]);
    });

    it.each(['XTXT_λ', 'XTXT_a', 'XTXT_ab', 'XTXT_hi'])('adds %s with addPart() as an unknown part', (code) => {
      const twin = new BlissSVGBuilder('B313');
      twin.glyph(0).addPart(asTwin(code));
      const builder = new BlissSVGBuilder('B313');
      builder.glyph(0).addPart(code);

      expect(shown(builder)).toEqual(spelledBack(shown(twin), 'QTXT_', 'XTXT_'));
      expect(codesAndSources(builder)).toEqual([['UNKNOWN_CODE', code]]);
    });
  });

  describe('when a definition holds or carries the old internal key', () => {
    it.each([
      ['a bare name of the key', { codeString: 'XTXT_λ' }],
      ['a typed glyph of the key', { type: 'glyph', codeString: 'XTXT_λ' }],
      ['a typed glyph of the key over a built-in letter', { type: 'glyph', codeString: 'XTXT_a' }],
      ['a typed glyph of the key over two letters', { type: 'glyph', codeString: 'XTXT_ab' }],
      ['a typed glyph with the key as a part', { type: 'glyph', codeString: 'B291;XTXT_λ' }],
      ['a shape of the key', { type: 'shape', codeString: 'XTXT_λ' }],
      ['a shape of the key over two letters', { type: 'shape', codeString: 'XTXT_ab' }],
      ['a shape with the key placed as a part', { type: 'shape', codeString: 'HL8;XTXT_λ:2,0' }],
      ['a bare word holding the key', { codeString: 'B291/XTXT_λ' }],
    ])('judges and draws %s as the same definition with a name no reader knew', (label, definition) => {
      const twinResult = BlissSVGBuilder.define({ XR_TWIN: asTwin(definition) });
      const twinUses = ['XR_TWIN', 'XR_TWIN/Xb', 'B291;XR_TWIN', '[color=red]XR_TWIN'].map((use) => shown(new BlissSVGBuilder(use)));
      BlissSVGBuilder.removeDefinition('XR_TWIN');
      const result = BlissSVGBuilder.define({ XR_KEYED: definition });
      const uses = ['XR_KEYED', 'XR_KEYED/Xb', 'B291;XR_KEYED', '[color=red]XR_KEYED'].map((use) => shown(new BlissSVGBuilder(use)));
      BlissSVGBuilder.removeDefinition('XR_KEYED');

      expect(result).toEqual(spelledBack(spelledBack(twinResult, 'QTXT_', 'XTXT_'), 'XR_TWIN', 'XR_KEYED'));
      expect(uses).toEqual(spelledBack(spelledBack(twinUses, 'QTXT_', 'XTXT_'), 'XR_TWIN', 'XR_KEYED'));
    });

    it('reaches a definition named XTXT_a by its name', () => {
      BlissSVGBuilder.define({ XTXT_a: { codeString: 'B291' } });
      const named = new BlissSVGBuilder('XTXT_a/B313');
      const report = { svg: named.svgCode, string: named.toString(), preserveString: named.toString({ preserve: true }), warnings: named.warnings };
      BlissSVGBuilder.removeDefinition('XTXT_a');

      expect(report).toEqual({
        svg: new BlissSVGBuilder('B291/B313').svgCode,
        string: 'B291/B313',
        preserveString: 'XTXT_a/B313',
        warnings: [],
      });
    });

    it('reports a glyph, a shape and a drawn shape named with the key by the name as written, at every level', () => {
      BlissSVGBuilder.define({
        XTXT_g: { type: 'glyph', codeString: 'HL8;VL8' },
        XTXT_s: { type: 'shape', codeString: 'HL8;VL8' },
        XTXT_p: { type: 'shape', getPath: () => 'M0,0h4', width: 4, height: 4 },
      });
      const names = ['XTXT_g', 'B291;XTXT_s', 'B291;XTXT_p'].map((input) => keyNamesIn(new BlissSVGBuilder(input).snapshot()));
      const handles = ['XTXT_g', 'B291;XTXT_s', 'B291;XTXT_p'].map((input) => new BlissSVGBuilder(input).glyph(0))
        .map((glyph) => [glyph.codeName, glyph.part(0).codeName, glyph.part(1)?.codeName]);
      ['XTXT_g', 'XTXT_s', 'XTXT_p'].forEach((name) => BlissSVGBuilder.removeDefinition(name));

      expect(names).toEqual([[[2, 'XTXT_g'], [3, 'XTXT_g']], [[3, 'XTXT_s']], [[3, 'XTXT_p']]]);
      expect(handles).toEqual([['XTXT_g', 'XTXT_g', undefined], ['', 'B291', 'XTXT_s'], ['', 'B291', 'XTXT_p']]);
    });
  });

  describe('when an X code is written where no text opens', () => {
    it.each([
      ['B313;;Xa', 'B313;;Qa', 'Qa', 'Xa'],
      ['B313;;Xλ', 'B313;;Qλ', 'Qλ', 'Xλ'],
      ['B313;;XKarl', 'B313;;QKarl', 'QKarl', 'XKarl'],
      ['B313;;B81;Xa', 'B313;;B81;Qa', 'Qa', 'Xa'],
    ])('reads %s as it reads %s', (input, twinInput, standIn, name) => {
      const twin = shown(new BlissSVGBuilder(twinInput));

      expect(shown(new BlissSVGBuilder(input))).toEqual(spelledBack(twin, standIn, name));
    });

    // note: behind a "!" that closes nowhere an X code is no code at all. No
    // definition can be named by an X run, and every save of the name would
    // read back as its text, drawn, so it fails its character as "!B81" does.
    it.each([
      ['!x/XKarl', ''],
      ['!x/Xa', ''],
      ['!x/Xλ', ''],
      ['!x/Xa/B313', 'B313'],
      ['B313/!x/XAnna-Karin', 'B313'],
      ['!foo/B313/XKarl/Xa', 'B313'],
      ['!Karl/XKarl/Xa', ''],
      ['B313;!foo/XKarl/Xa', ''],
    ])('draws and saves %s as what is left without its characters that are no code: "%s"', (input, left) => {
      const { svg, string, preserveString, json, preserveJson } = shown(new BlissSVGBuilder(input));

      expect([string, preserveString]).toEqual([left, left]);
      expect(svg).toBe(new BlissSVGBuilder(left).svgCode);
      expect(JSON.stringify([json, preserveJson])).not.toMatch(/"codeName":"X/);
      for (const save of [json, preserveJson]) {
        const reloaded = new BlissSVGBuilder(save);
        expect([reloaded.svgCode, reloaded.warnings]).toEqual([svg, []]);
      }
    });

    it.each([
      ['B313;;Xa', [['UNKNOWN_CODE', 'Xa']]],
      ['!x/XKarl', [['UNKNOWN_CODE', '!x'], ['UNKNOWN_CODE', 'XKarl']]],
      ['!foo/B313/XKarl/Xa', [['UNKNOWN_CODE', '!foo'], ['UNKNOWN_CODE', 'XKarl'], ['UNKNOWN_CODE', 'Xa']]],
      ['!foo/Xa/Xa', [['UNKNOWN_CODE', '!foo'], ['UNKNOWN_CODE', 'Xa'], ['UNKNOWN_CODE', 'Xa']]],
      ['!x/Xa:2,3', [['UNKNOWN_CODE', '!x'], ['UNKNOWN_CODE', 'Xa:2,3']]],
    ])('reports %s by unknown codes only, each where it is written', (input, expected) => {
      expect(codesAndSources(new BlissSVGBuilder(input))).toEqual(expected);
    });

    it('keeps the space before a later word of X codes behind the mark, as before any word left empty', () => {
      const builder = new BlissSVGBuilder('B313/!foo/Xa//Xb/Xc');

      expect(builder.toString()).toBe('B313//');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B313//!B81').svgCode);
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
    });

    it('keeps a name that only starts as an X run the unknown code it is', () => {
      const builder = new BlissSVGBuilder('!x/Xa5');

      expect(codesAndSources(builder)).toEqual([['UNKNOWN_CODE', 'Xa5'], ['UNKNOWN_CODE', '!x']]);
      expect(builder.toString()).toBe('Xa5');
    });

    it('draws the letters written before the mark and none after it', () => {
      const letters = new BlissSVGBuilder('XKarl/!foo/Xa/Xb').snapshot().children
        .flatMap((word) => word.children.map((character) => character.char));

      expect(letters.filter(Boolean)).toEqual(['K', 'a', 'r', 'l']);
    });
  });
});
