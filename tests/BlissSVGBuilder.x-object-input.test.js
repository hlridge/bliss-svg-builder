import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that an X code in a composition object is read as the inline text
 * that means the same, so an object and a save of an older library give the
 * tree, the picture, the saves and the warnings their string gives.
 *
 * Covers:
 * - A part named by an X code: one letter, a run of several, a run with a
 *   hyphen, a run with a letter that has no built-in shape, in the first part
 *   and in a later one, with options, a position and a head designation.
 * - Saves as 1.1.0 wrote them, plain and deep, read as the X string they
 *   were saved from, with no X in what is saved again; a refusal 1.1.0
 *   saved on an X code is not read back; a preserve save of a letter
 *   character (`B29`) draws as its string.
 * - A character named by an X code: the name is dropped, its parts say what
 *   it draws; with no parts it is named by the text the code spells, so no
 *   save of it writes an X code.
 * - Derived letter data in an object (`char`, `kerningRules`,
 *   `isExternalGlyph`, `shrinksPrecedingWordSpace`): not read back.
 * - An X code where no code of a character is read (a `;;` list), and a code
 *   that never was an X run (`Xa5`, `X-`, `MAXWELL`): as before.
 * - `merge()` of a builder whose save holds X codes.
 *
 * Does NOT cover:
 * - An X run in a written string, see
 *   `BlissSVGBuilder.x-written-strings.test.js`; which text an X string is
 *   written as, see `bliss-x-spelling.test.js`.
 * - An object that holds a text, see
 *   `BlissSVGBuilder.text-letter-saves.test.js`.
 * - A definition whose code string is an X code, and the letter characters
 *   `B29` to `B80`: read at doors of their own.
 * - The internal key `XTXT_` in an object, see
 *   `BlissElement.codename-contract.test.js` (no stable release saved it).
 * - A character object with a name and no parts, which draws nothing
 *   whatever it names (backlog); only that an X name there stays reported
 *   and is held in its text spelling.
 *
 * The cases are it.each tables (the guide's sanctioned inline-table form),
 * one row an object, which takes the file past the ~30-test soft cap.
 */

// What a builder draws, saves and reports.
const shown = (builder) => ({
  svg: builder.svgCode,
  string: builder.toString(),
  json: builder.toJSON(),
  deep: builder.toJSON({ deep: true }),
  warnings: builder.warnings,
});

// A composition object of one word holding the given characters.
const word = (...glyphs) => ({ groups: [{ glyphs }] });

// A character named by its code, as a save writes one.
const named = (code) => ({ parts: [{ codeName: code }], codeName: code });

// One X letter as 1.1.0 saved it, plain and deep.
const saved = (code) => ({ parts: [{ codeName: code }], codeName: code });
const savedDeep = (code) => ({ ...saved(code), isExternalGlyph: true, char: code.slice(1), kerningRules: {} });

const B81_SAVED = { codeName: 'B81', isIndicator: true, width: 2 };
const B81_SAVED_DEEP = {
  ...B81_SAVED,
  parts: [{ codeName: 'AA2N', x: 0, y: 4, parts: [{ codeName: 'DL1-2N' }, { codeName: 'DL1-2S', x: 1, y: 0 }] }],
};
const WORD_REFUSAL_SAVED = {
  error: 'Multi-character text "Karl" is a word and cannot be composed with ;',
  errorCode: 'WORD_AS_PART',
};

describe('BlissSVGBuilder X codes in object input', () => {
  describe('when an object names a part by an X code', () => {
    it.each([
      ['!a!', word({ parts: [{ codeName: 'Xa' }] })],
      ['!ab!', word({ parts: [{ codeName: 'Xab' }] })],
      ['!Karl!', word({ parts: [{ codeName: 'XKarl' }] })],
      ['!Anna-Karin!', word({ parts: [{ codeName: 'XAnna-Karin' }] })],
      ['!λ!', word({ parts: [{ codeName: 'Xλ' }] })],
      ['!aλ!', word({ parts: [{ codeName: 'Xaλ' }] })],
      ['B313/!ab!/B291', word(named('B313'), { parts: [{ codeName: 'Xab' }] }, named('B291'))],
      ['H;!a!', word({ parts: [{ codeName: 'H' }, { codeName: 'Xa' }] })],
      ['!a!;!b!:3,0', word({ parts: [{ codeName: 'Xa' }, { codeName: 'Xb', x: 3, y: 0 }] })],
      ['!a!;B81', word({ parts: [{ codeName: 'Xa' }, { codeName: 'B81' }] })],
      ['!λ!;B81', word({ parts: [{ codeName: 'Xλ' }, { codeName: 'B81' }] })],
      ['[color=red]!ab!', word({ parts: [{ codeName: 'Xab' }], options: { color: 'red' } })],
      ['[color=red]>!ab!', word({ parts: [{ codeName: 'Xab', options: { color: 'red' } }] })],
      ['!ab!:2,3', word({ parts: [{ codeName: 'Xab', x: 2, y: 3 }] })],
      ['!ab!^/B313', word({ parts: [{ codeName: 'Xab' }], isHeadGlyph: true }, named('B313'))],
    ])('reads the object of %s as the string is read', (text, object) => {
      expect(shown(new BlissSVGBuilder(object))).toEqual(shown(new BlissSVGBuilder(text)));
    });

    it.each([
      ['H;!ab!', '!ab!', word({ parts: [{ codeName: 'H' }, { codeName: 'Xab' }] })],
      ['!ab!;B81', '!ab!', word({ parts: [{ codeName: 'Xab' }, { codeName: 'B81' }] })],
      ['H;!Anna-Karin!', '!Anna-Karin!', word({ parts: [{ codeName: 'H' }, { codeName: 'XAnna-Karin' }] })],
      ['H;!aλ!', '!aλ!', word({ parts: [{ codeName: 'H' }, { codeName: 'Xaλ' }] })],
    ])('refuses the run in the object of %s as the word it is', (text, source, object) => {
      const builder = new BlissSVGBuilder(object);
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['WORD_AS_PART', source]]);
      expect(shown(builder)).toEqual(shown(new BlissSVGBuilder(text)));
    });

    it('holds one character a letter for a run of several letters in one part', () => {
      // item of the release notes: an object's `Xab` was one text character
      expect(new BlissSVGBuilder(word({ parts: [{ codeName: 'Xab' }] })).toJSON().groups).toEqual([{
        glyphs: [{ parts: [{ text: 'a' }] }, { parts: [{ text: 'b' }] }],
      }]);
    });

    it('reads an X code inside a part of a part as the letter it names', () => {
      const object = word({ parts: [{ codeName: 'B313' }, { parts: [{ codeName: 'H' }, { codeName: 'Xa' }] }] });
      const text = word({ parts: [{ codeName: 'B313' }, { parts: [{ codeName: 'H' }, { text: 'a' }] }] });
      expect(shown(new BlissSVGBuilder(object))).toEqual(shown(new BlissSVGBuilder(text)));
      expect(JSON.stringify(new BlissSVGBuilder(object).toJSON({ deep: true }))).toContain('{"text":"a"}');
    });
  });

  describe('when an object is a save an older library wrote', () => {
    const OLDER_SAVES = [
      ['plain', 'XKarl', word(saved('XK'), saved('Xa'), saved('Xr'), saved('Xl'))],
      ['deep', 'XKarl', word(savedDeep('XK'), savedDeep('Xa'), savedDeep('Xr'), savedDeep('Xl'))],
      ['plain', '[color=red]XKarl', word({ ...saved('XK'), options: { color: 'red' } }, saved('Xa'), saved('Xr'), saved('Xl'))],
      ['plain', 'XKarl^', word(saved('XK'), saved('Xa'), saved('Xr'), { ...saved('Xl'), isHeadGlyph: true })],
      ['plain', 'XKarl:2,3', word(saved('XK'), saved('Xa'), saved('Xr'),
        { parts: [{ codeName: 'Xl', x: 2, y: 3 }], isExternalGlyph: true, char: 'l', kerningRules: {} })],
      ['plain', 'XKarl;;B81', { groups: [{
        glyphs: [saved('XK'), saved('Xa'), saved('Xr'), saved('Xl')],
        wordIndicators: { codes: ['B81'], stripSemantic: false },
      }] }],
      ['plain', 'B313/XKarl//Xab', { groups: [
        { glyphs: [named('B313'), saved('XK'), saved('Xa'), saved('Xr'), saved('Xl')] },
        { glyphs: [{ parts: [{ codeName: 'TSP' }] }] },
        { glyphs: [saved('Xa'), saved('Xb')] },
      ] }],
      ['plain', 'XAnna-Karin', word({ parts: [{ codeName: 'XAnna-Karin' }], isExternalGlyph: true })],
      ['plain', '[color=red]XAnna-Karin', word({ parts: [{ codeName: 'XAnna-Karin' }], isExternalGlyph: true, options: { color: 'red' } })],
      ['plain', 'XAnna-Karin:2,3', word({ parts: [{ codeName: 'XAnna-Karin', x: 2, y: 3 }], isExternalGlyph: true })],
      ['plain', 'Xhαllo', word({ parts: [{ codeName: 'Xhαllo' }], isExternalGlyph: true })],
      ['plain', 'Xλ', word(saved('Xλ'))],
      ['deep', 'Xλ', word({ ...saved('Xλ'), isExternalGlyph: true, char: 'λ' })],
      ['plain', 'Xa/Xλ', word({ parts: [{ codeName: 'Xaλ' }], isExternalGlyph: true })],
      ['plain', 'H;Xa', word({ parts: [{ codeName: 'H' }, { codeName: 'Xa' }] })],
      ['plain', 'Xa;Xb:3,0', word({ parts: [{ codeName: 'Xa' }, { codeName: 'Xb', x: 3, y: 0 }], isExternalGlyph: true, char: 'a', kerningRules: {} })],
      ['plain', 'Xa;B81', word({ parts: [{ codeName: 'Xa' }, B81_SAVED], isExternalGlyph: true, char: 'a', kerningRules: {} })],
      ['deep', 'Xa;B81', word({ parts: [{ codeName: 'Xa' }, B81_SAVED_DEEP], isExternalGlyph: true, char: 'a', kerningRules: {} })],
      ['plain', 'Xhαllo;B81', word({ parts: [{ codeName: 'Xhαllo' }, B81_SAVED], isExternalGlyph: true })],
      ['plain', 'XKarl;B81', word({ parts: [{ codeName: 'XKarl', ...WORD_REFUSAL_SAVED }, B81_SAVED] })],
      ['plain', 'H;XAnna-Karin', word({ parts: [{ codeName: 'H' }, { codeName: 'XAnna-Karin' }] })],
      ['plain', 'H;Xaλ', word({ parts: [{ codeName: 'H' }, { codeName: 'Xaλ' }] })],
    ];

    it.each(OLDER_SAVES)('reads the %s save of %s as the string is read', (_kind, written, save) => {
      expect(shown(new BlissSVGBuilder(save))).toEqual(shown(new BlissSVGBuilder(written)));
    });

    it.each(OLDER_SAVES)('writes no X code after reading the %s save of %s', (_kind, _written, save) => {
      const builder = new BlissSVGBuilder(save);
      expect(builder.toString()).not.toMatch(/X/);
      expect(JSON.stringify(builder.toJSON({ deep: true }))).not.toMatch(/X/);
      expect(builder.warnings.map((warning) => warning.source).join(' ')).not.toMatch(/X/);
    });

    it('judges a run anew where the older library had refused it', () => {
      // 1.1.0 refused `[color=red][x=2]XKarl` and saved the run as one refused
      // part; the refusal was of the X code, and the text is a word of its own
      const save = word({ parts: [{ codeName: 'XKarl', ...WORD_REFUSAL_SAVED }], options: { color: 'red' } });
      expect(shown(new BlissSVGBuilder(save))).toEqual(shown(new BlissSVGBuilder('[color=red]!Karl!')));
    });

    it('draws the preserve save of a letter character as the string is drawn', () => {
      // 1.1.0 saved `B29` under preserve as a character named `Xa` whose
      // part is `B29`: the letter data came with the name
      const save = word({ parts: [{ codeName: 'B29' }], codeName: 'Xa' }, saved('Xb'));
      expect(new BlissSVGBuilder(save).svgCode).toBe(new BlissSVGBuilder('B29/Xb').svgCode);
    });

    it('leaves the object it was handed as it was', () => {
      const save = word(saved('XK'), saved('Xa'));
      new BlissSVGBuilder(save);
      expect(save).toEqual(word(saved('XK'), saved('Xa')));
    });
  });

  describe('when a character object is named by an X code', () => {
    it.each([
      ['codeName', word({ codeName: 'Xa', parts: [{ codeName: 'Xa' }] })],
      ['glyphCode', word({ glyphCode: 'Xa', parts: [{ codeName: 'Xa' }] })],
    ])('reports no code name for a letter named in %s', (_field, object) => {
      const builder = new BlissSVGBuilder(object);
      const letter = builder.glyph(0);
      expect(letter.codeName).toBe('');
      expect(letter.char).toBe('a');
      expect(letter.isText).toBe(true);
      expect(builder.toJSON().groups).toEqual([{ glyphs: [{ parts: [{ text: 'a' }] }] }]);
    });

    it.each([
      ['codeName'],
      ['glyphCode'],
    ])('reads a run named in %s over the one part it is as its letters', (field) => {
      const builder = new BlissSVGBuilder(word({ [field]: 'XAnna-Karin', parts: [{ codeName: 'XAnna-Karin' }] }));
      expect(shown(builder)).toEqual(shown(new BlissSVGBuilder('!Anna-Karin!')));
    });

    it('draws the parts of a character whose X name says something else', () => {
      const named = new BlissSVGBuilder(word({ codeName: 'Xa', parts: [{ codeName: 'B313' }] }));
      const unnamed = new BlissSVGBuilder(word({ parts: [{ codeName: 'B313' }] }));
      expect(shown(named)).toEqual(shown(unnamed));
    });

    it('reports a character that has an X name and no parts, as it does any name there', () => {
      const builder = new BlissSVGBuilder(word({ codeName: 'Xab' }));
      expect(builder.warnings.map((warning) => warning.code)).toContain('UNKNOWN_CODE');
    });

    it.each([
      ['codeName', 'Xa', '!a!'],
      ['glyphCode', 'Xa', '!a!'],
      ['codeName', 'XKarl', '!Karl!'],
      ['glyphCode', 'XAnna-Karin', '!Anna-Karin!'],
      ['codeName', 'Xλ', '!λ!'],
    ])('holds a character named in %s by %s, with no parts, as one named by %s', (field, code, spelling) => {
      const held = new BlissSVGBuilder(word({ [field]: code }));
      const twin = new BlissSVGBuilder(word({ [field]: spelling }));
      const saves = (builder) => [
        builder.toString(), builder.toString({ preserve: true }), builder.toJSON(), builder.toJSON({ preserve: true }),
        builder.toJSON({ deep: true }), builder.svgCode, builder.warnings.map((warning) => warning.code),
      ];

      expect(saves(held)).toEqual(saves(twin));
      expect(held.toString()).toBe(spelling);
      expect(held.toJSON().groups).toEqual([{ glyphs: [{ codeName: spelling }] }]);
    });

    it('keeps a name that is no X run on a character with no parts', () => {
      expect(new BlissSVGBuilder(word({ codeName: 'Xa5' })).toString()).toBe('Xa5');
    });

    it('gives no letter data to a character that has a code of its own over a text part', () => {
      const character = new BlissSVGBuilder(word({ glyphCode: 'NOPE', parts: [{ text: 'b' }] })).glyph(0);

      expect([character.codeName, character.char, character.isExternalGlyph]).toEqual(['NOPE', '', false]);
    });
  });

  describe('when an object holds derived letter data', () => {
    it.each([
      ['!λ!/!a!', word({ parts: [{ text: 'λ' }], char: 'V', kerningRules: { a: -3 } }, { parts: [{ text: 'a' }] })],
      ['!hα!/!A!', word({ parts: [{ text: 'hα' }], char: 'V', kerningRules: { A: -3 } }, { parts: [{ text: 'A' }] })],
      ['!A!/!V!', word({ parts: [{ text: 'A' }], char: 'x', kerningRules: {} }, { parts: [{ text: 'V' }], isExternalGlyph: false })],
      ['!ab!;B81/!V!', word({ parts: [{ text: 'ab' }, { codeName: 'B81' }], char: 'A', kerningRules: { V: -3 } }, { parts: [{ text: 'V' }] })],
      ['!ab!;B81/B313', word({ parts: [{ text: 'ab' }, { codeName: 'B81' }], isExternalGlyph: true }, named('B313'))],
      ['B313/!ab!;B81/!V!', word(named('B313'), { parts: [{ text: 'ab' }, { codeName: 'B81' }], isExternalGlyph: true }, { parts: [{ text: 'V' }] })],
      ['XA/XV', word({ ...saved('XA'), char: 'x', kerningRules: {} }, saved('XV'))],
    ])('draws %s by its letters, not by the data written beside them', (text, object) => {
      expect(shown(new BlissSVGBuilder(object))).toEqual(shown(new BlissSVGBuilder(text)));
    });

    it('keeps the word space before a letter that an object says pulls it in', () => {
      const spaced = (letter) => ({ groups: [
        { glyphs: [named('B313')] },
        { glyphs: [{ parts: [{ codeName: 'TSP' }] }] },
        { glyphs: [letter] },
      ] });
      const told = new BlissSVGBuilder(spaced({ parts: [{ text: 'a' }], shrinksPrecedingWordSpace: true }));
      expect(shown(told)).toEqual(shown(new BlissSVGBuilder(spaced({ parts: [{ text: 'a' }] }))));
    });
  });

  describe('when an X code stands where no code of a character is read', () => {
    it('keeps an X code in the list of word indicators as written', () => {
      const builder = new BlissSVGBuilder({ groups: [{
        glyphs: [named('B313')],
        wordIndicators: { codes: ['Xa'] },
      }] });
      expect(builder.warnings.map((warning) => warning.source)).toEqual(['Xa']);
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B313').svgCode);
    });

    it('keeps an X in an option value and in a caption as written', () => {
      const builder = new BlissSVGBuilder({ groups: [{
        glyphs: [{ ...named('B313'), options: { title: 'XKarl' } }],
        options: { caption: 'Xavier' },
      }] });
      expect(builder.toString()).toBe('[title=XKarl]B313{Xavier}');
    });

    it.each([
      ['Xa5'],
      ['X-'],
      ["Xdon't"],
      ['MAXWELL'],
      ['Xa/Xb'],
    ])('leaves the part code %s the unknown code it is', (code) => {
      const builder = new BlissSVGBuilder(word({ parts: [{ codeName: code }] }));
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['UNKNOWN_CODE', code]]);
      expect(builder.toJSON().groups).toEqual([{ glyphs: [{ parts: [{ codeName: code }] }] }]);
    });
  });

  describe('when a builder whose save holds X codes is merged', () => {
    it('adds the letters a string of the same would add', () => {
      const older = { toJSON: () => word(savedDeep('XK'), savedDeep('Xa'), { parts: [{ codeName: 'XAnna-Karin' }], isExternalGlyph: true }) };
      const merged = new BlissSVGBuilder('B313').merge(older);
      const written = new BlissSVGBuilder('B313').merge(new BlissSVGBuilder('XKa/XAnna-Karin'));
      expect(shown(merged)).toEqual(shown(written));
      expect(merged.toString()).toBe('B313//!KaAnna-Karin!');
    });
  });
});
