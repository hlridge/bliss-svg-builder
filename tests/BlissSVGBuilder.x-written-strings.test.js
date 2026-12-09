import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that an X run in a written string is read as the inline text that
 * means the same, wherever a string of code is read: the constructor and
 * every call that takes a code.
 *
 * Covers:
 * - An X string handed to the constructor: the tree, the picture, the save
 *   and the warnings of its text spelling, with no X in any of them.
 * - An X written where no code is read (a caption block, an option value, an
 *   inline text, a `;;` list): kept as written.
 * - What never was an X run (`Xa5`, `X-`, `MAXWELL`): the unknown code it was.
 * - A warning about an X string: quotes the text spelling.
 * - An X run of several letters where one character or one part is expected:
 *   refused as the word it is, a run with a hyphen included.
 * - One call of each kind that takes a code (a word, a character, a part), on
 *   the builder and on a handle.
 * - A word of several characters handed to a call that takes a part: held
 *   refused in its text spelling, so the save of it writes no X code.
 *
 * Does NOT cover:
 * - Which text an X string is written as, see `bliss-x-spelling.test.js`.
 * - The tree a text makes and how its letters stand, see
 *   `BlissSVGBuilder.text-letters.test.js`; the same calls with a text, see
 *   `ElementHandle.text-letters.test.js`.
 * - X codes in object input and in a definition's code string, and the
 *   letter characters `B29` to `B80`: read at doors of their own.
 *
 * The cases are it.each tables (the guide's sanctioned inline-table form),
 * one row an input or a call, which takes the file past the ~30-test soft cap.
 */

// What a builder draws, saves and reports.
const shown = (builder) => ({
  svg: builder.svgCode,
  string: builder.toString(),
  json: builder.toJSON(),
  warnings: builder.warnings,
});

// The builder a call leaves, started from a string.
const edited = (start, edit) => {
  const builder = new BlissSVGBuilder(start);
  edit(builder);
  return builder;
};

// What each character reports of itself, in order.
const charactersOf = (builder) => {
  const characters = [];
  builder.traverse((element) => {
    if (element.level === 2) characters.push(element);
  });
  return characters;
};

const SAME_AS_WRITTEN = 'leaves what %s writes after %s on %s';
const expectSameAsWritten = (written, _call, start, edit) => {
  expect(shown(edited(start, edit))).toEqual(shown(new BlissSVGBuilder(written)));
};

describe('BlissSVGBuilder X runs in written strings', () => {
  describe('when an X string is handed to the constructor', () => {
    it.each([
      ['XKarl', '!Karl!'],
      ['Xa', '!a!'],
      ['XK/Xa/Xr/Xl', '!Karl!'],
      ['XK/[color=red]Xa/Xrl', '!K!/[color=red]!a!/!rl!'],
      ['XAnna-Karin', '!Anna-Karin!'],
      ['Xλμ', '!λμ!'],
      ['Xa/Xλ', '!aλ!'],
      ['XKarl;B81', '!Karl!;B81'],
      ['Xa;B81', '!a!;B81'],
      ['H;Xa', 'H;!a!'],
      ['Xa;Xb:3,0', '!a!;!b!:3,0'],
      ['[color=red]XKarl', '[color=red]!K!/!arl!'],
      ['[color=red]>XKarl', '[color=red]>!K!/!arl!'],
      ['XKarl:2,3', '!Kar!/!l!:2,3'],
      ['XKarl^', '!Karl!^'],
      ['XKarl;;B81', '!Karl!;;B81'],
      ['XKarl{hi}', '!Karl!{hi}'],
      ['B313/XKarl/B291', 'B313/!Karl!/B291'],
      ['XKarl//XAnna', '!Karl!//!Anna!'],
      ['[color=red]||XKarl', '[color=red]||!Karl!'],
      ['[color=red]|XKarl', '[color=red]|!Karl!'],
      ['XA/RK:-1/XV', '!A!/RK:-1/!V!'],
      [' X Karl / B313 ', '!Karl!/B313'],
    ])('reads %s as %s is read', (written, text) => {
      expect(shown(new BlissSVGBuilder(written))).toEqual(shown(new BlissSVGBuilder(text)));
    });

    it('saves the run in the text spelling', () => {
      expect(new BlissSVGBuilder('XKarl').toString()).toBe('!Karl!');
      expect(new BlissSVGBuilder('B313/XKarl^//Xa;B81').toString()).toBe('B313/!Karl!^//!a!;B81');
    });

    it('holds one character a letter, each a text part with the letter', () => {
      expect(new BlissSVGBuilder('XKarl').toJSON().groups).toEqual([{
        glyphs: [
          { parts: [{ text: 'K' }] },
          { parts: [{ text: 'a' }] },
          { parts: [{ text: 'r' }] },
          { parts: [{ text: 'l' }] },
        ],
      }]);
    });

    it('reports each letter as a text letter with no code name', () => {
      const letters = charactersOf(new BlissSVGBuilder('XKarl'));
      expect(letters.map((letter) => letter.char)).toEqual(['K', 'a', 'r', 'l']);
      expect(letters.map((letter) => letter.codeName)).toEqual(['', '', '', '']);
      expect(letters.map((letter) => letter.isText)).toEqual([true, true, true, true]);
      expect(letters.map((letter) => letter.isExternalGlyph)).toEqual([true, true, true, true]);
    });

    it('holds one character for each letter of a run with a hyphen', () => {
      const letters = charactersOf(new BlissSVGBuilder('XAnna-Karin'));
      expect(letters.map((letter) => letter.char)).toEqual(['A', 'n', 'n', 'a', '-', 'K', 'a', 'r', 'i', 'n']);
    });

    it('reports the letter of a one-letter run that has no built-in shape', () => {
      const [letter] = charactersOf(new BlissSVGBuilder('Xλ'));
      expect(letter.char).toBe('λ');
      expect(letter.codeName).toBe('');
      expect(letter.isText).toBe(true);
    });
  });

  describe('when an X is written where no code is read', () => {
    it('keeps a caption block as written', () => {
      const builder = new BlissSVGBuilder('B313{Xavier}');
      expect(builder.toJSON().groups[0].options).toEqual({ caption: 'Xavier' });
      expect(builder.toString()).toBe('B313{Xavier}');
      expect(builder.warnings).toEqual([]);
    });

    it('keeps an option value as written', () => {
      const builder = new BlissSVGBuilder('[title=XKarl]||B313');
      expect(builder.svgCode).toContain('title="XKarl"');
      expect(builder.toString()).toBe('[title=XKarl]||B313');
      expect(charactersOf(builder).map((character) => character.codeName)).toEqual(['B313']);
    });

    it('keeps a caption written as an option as written', () => {
      const builder = new BlissSVGBuilder('[caption=XKarl]B313');
      expect(builder.toJSON().groups[0].glyphs[0].options).toEqual({ caption: 'XKarl' });
      expect(builder.toString()).toBe('[caption=XKarl]B313');
    });

    it('reads an X inside an inline text as the letter X', () => {
      const builder = new BlissSVGBuilder('!XKarl!');
      expect(charactersOf(builder).map((letter) => letter.char)).toEqual(['X', 'K', 'a', 'r', 'l']);
      expect(builder.toString()).toBe('!XKarl!');
    });

    it('reads no letter from an X code in the list a ;; opens', () => {
      const builder = new BlissSVGBuilder('B313;;Xa');
      expect(charactersOf(builder).map((character) => character.codeName)).toEqual(['B313']);
      expect(builder.toString()).toBe('B313');
      expect(builder.warnings.map((warning) => warning.source)).toEqual(['Xa']);
    });
  });

  describe('when what is written never was an X run', () => {
    it.each(['Xa5', 'X-', "Xdon't", 'MAXWELL'])('reports %s as the unknown code it is', (written) => {
      const builder = new BlissSVGBuilder(written);
      expect(builder.warnings).toEqual([{
        code: 'UNKNOWN_CODE',
        message: `Unknown or invalid code: "${written}"`,
        source: written,
      }]);
    });
  });

  describe('when a warning names an X run', () => {
    it('quotes a word in a part in the text spelling', () => {
      expect(new BlissSVGBuilder('XKarl;B81').warnings).toEqual([{
        code: 'WORD_AS_PART',
        message: 'Multi-character text "Karl" is a word and cannot be composed with ;',
        source: '!Karl!',
      }]);
    });

    it('quotes a run with a letter that has no built-in shape in the text spelling', () => {
      expect(new BlissSVGBuilder('Xλμ').warnings).toEqual([{
        code: 'MISSING_LETTER_SHAPES',
        message: 'No letter shape for "λ", "μ" in an inline text: each is drawn as an empty box.',
        source: '!λμ!',
      }]);
    });

    it('quotes the letter a position that cannot be read was written after', () => {
      const builder = new BlissSVGBuilder('XKarl:abc');
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['MALFORMED_COORDINATES', '!l!:abc']]);
      expect(builder.toString()).toBe('!Kar!');
    });
  });

  describe('when an X run of several letters stands where a part is expected', () => {
    it.each([
      ['H;XKarl', '!Karl!'],
      ['H;XAnna-Karin', '!Anna-Karin!'],
      ['B313;XAnna-Karin:3,0', '!Anna-Karin!'],
      ['XAnna-Karin;B81', '!Anna-Karin!'],
      ['H;Xaλ', '!aλ!'],
    ])('refuses %s as a word in a part, naming %s', (written, named) => {
      const builder = new BlissSVGBuilder(written);
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['WORD_AS_PART', named]]);
      expect(charactersOf(builder).map((character) => character.width)).toEqual([0]);
    });

    it.each(['H;Xa', 'Xa;Xb:3,0', 'B313;Xa:3,0', 'Xa;B81'])('draws %s, one letter in a part, with no warning', (written) => {
      const builder = new BlissSVGBuilder(written);
      expect(builder.warnings).toEqual([]);
      expect(charactersOf(builder)[0].width).toBeGreaterThan(0);
    });
  });

  describe('when an X code is handed to a call that takes a word', () => {
    it.each([
      ['B313//!Karl!', 'builder.addGroup(XKarl)', 'B313', (b) => b.addGroup('XKarl')],
      ['B313//!Anna-Karin!', 'builder.addGroup(XAnna-Karin)', 'B313', (b) => b.addGroup('XAnna-Karin')],
      ['B313//[color=red]|!Karl!', 'builder.addGroup(XKarl, { color })', 'B313', (b) => b.addGroup('XKarl', { color: 'red' })],
      ['!Karl!//B313', 'builder.insertGroup(0, XKarl)', 'B313', (b) => b.insertGroup(0, 'XKarl')],
      ['!Karl!//B291', 'builder.replaceGroup(0, XKarl)', 'B313//B291', (b) => b.replaceGroup(0, 'XKarl')],
      ['!Karl!', 'builder.replaceElement(0, XKarl)', 'B313', (b) => b.replaceElement(0, 'XKarl')],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);

    // note: a word added as an element stands beside its neighbour with no
    // space between them, which no string writes as two words, so these are
    // held to the same call with the text
    it.each([
      ['builder.addElement', (b, code) => b.addElement(code)],
      ['builder.insertElement', (b, code) => b.insertElement(0, code)],
    ])('leaves what %s leaves with !Karl! when handed XKarl', (_call, edit) => {
      expect(shown(edited('B313', (b) => edit(b, 'XKarl')))).toEqual(shown(edited('B313', (b) => edit(b, '!Karl!'))));
    });
  });

  describe('when an X code is handed to a call that takes a character', () => {
    it.each([
      ['B313/!a!', 'group.addGlyph(Xa)', 'B313', (b) => b.group(0).addGlyph('Xa')],
      ['B313/[color=red]!a!', 'group.addGlyph(Xa, { color })', 'B313', (b) => b.group(0).addGlyph('Xa', { color: 'red' })],
      ['B313/!a!;B81', 'group.addGlyph(Xa;B81)', 'B313', (b) => b.group(0).addGlyph('Xa;B81')],
      ['B313/!λ!', 'group.addGlyph(Xλ)', 'B313', (b) => b.group(0).addGlyph('Xλ')],
      ['!a!/B313', 'group.insertGlyph(0, Xa)', 'B313', (b) => b.group(0).insertGlyph(0, 'Xa')],
      ['B313/!a!', 'group.replaceGlyph(1, Xa)', 'B313/B291', (b) => b.group(0).replaceGlyph(1, 'Xa')],
      ['!Korl!', 'glyph.replace(Xo)', '!Karl!', (b) => b.glyph(1).replace('Xo')],
      ['B313/!a!', 'builder.addGlyph(Xa)', 'B313', (b) => b.addGlyph('Xa')],
      ['XKarl', 'group.addGlyph(Xl)', 'XKar', (b) => b.group(0).addGlyph('Xl')],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);

    it.each([
      ['group.addGlyph', 'XKarl', 4, (b, code) => b.group(0).addGlyph(code)],
      ['group.addGlyph', 'XAnna-Karin', 10, (b, code) => b.group(0).addGlyph(code)],
      ['group.insertGlyph', 'Xab', 2, (b, code) => b.group(0).insertGlyph(0, code)],
      ['group.replaceGlyph', 'Xab', 2, (b, code) => b.group(0).replaceGlyph(0, code)],
      ['glyph.replace', 'Xab', 2, (b, code) => b.glyph(0).replace(code)],
      ['builder.addGlyph', 'Xab', 2, (b, code) => b.addGlyph(code)],
    ])('throws from %s for the run %s, the word of %i letters it is, and leaves the builder as it was', (_call, code, count, edit) => {
      const builder = new BlissSVGBuilder('B313');
      expect(() => edit(builder, code)).toThrow(`Expected a single glyph, but code "${code}" produced ${count} glyphs`);
      expect(shown(builder)).toEqual(shown(new BlissSVGBuilder('B313')));
    });
  });

  describe('when an X code is handed to a call that takes a part', () => {
    it.each([
      ['B313;!a!', 'glyph.addPart(Xa)', 'B313', (b) => b.glyph(0).addPart('Xa')],
      ['B313;!a!:3,0', 'glyph.addPart(Xa:3,0)', 'B313', (b) => b.glyph(0).addPart('Xa:3,0')],
      ['B313;[color=red]>!a!', 'glyph.addPart(Xa, { color })', 'B313', (b) => b.glyph(0).addPart('Xa', { color: 'red' })],
      ['!a!;B313', 'glyph.insertPart(0, Xa)', 'B313', (b) => b.glyph(0).insertPart(0, 'Xa')],
      ['!a!;B81', 'glyph.replacePart(0, Xa)', 'B313;B81', (b) => b.glyph(0).replacePart(0, 'Xa')],
      ['B313;!a!', 'part.replace(Xa)', 'B313;B81', (b) => b.glyph(0).part(1).replace('Xa')],
      ['B313;!a!', 'group.addPart(Xa)', 'B313', (b) => b.group(0).addPart('Xa')],
      ['B313;!a!', 'builder.addPart(Xa)', 'B313', (b) => b.addPart('Xa')],
      ['B313;!ab!', 'glyph.addPart(Xab)', 'B313', (b) => b.glyph(0).addPart('Xab')],
      ['B313;!Anna-Karin!', 'glyph.addPart(XAnna-Karin)', 'B313', (b) => b.glyph(0).addPart('XAnna-Karin')],
      ['!ab!;B313', 'glyph.insertPart(0, Xab)', 'B313', (b) => b.glyph(0).insertPart(0, 'Xab')],
      ['B313;!aλ!', 'glyph.addPart(Xaλ)', 'B313', (b) => b.glyph(0).addPart('Xaλ')],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);

    it('refuses a run of several letters in the words of a text, quoting the text spelling', () => {
      expect(edited('B313', (b) => b.glyph(0).addPart('Xab')).warnings).toEqual([{
        code: 'WORD_AS_PART',
        message: 'Multi-character text "ab" is a word and cannot be composed with ;',
        source: '!ab!',
      }]);
    });

    it.each([
      ['XK/Xa', '!K!/!a!'],
      ['XK/B313', '!K!/B313'],
      ['XKarl^', '!Karl!^'],
      ['XKarl;;B81', '!Karl!;;B81'],
      ['[color=red]XKarl/B313', '[color=red]!K!/!arl!/B313'],
    ])('holds the refused word %s as the word %s is held', (code, spelling) => {
      const held = edited('B313', (b) => b.glyph(0).addPart(code));

      expect(shown(held)).toEqual(shown(edited('B313', (b) => b.glyph(0).addPart(spelling))));
      expect(held.toString()).toBe(`B313;${spelling}`);
      expect(held.warnings).toEqual([{
        code: 'WORD_AS_PART',
        message: `"${spelling}" is a word and cannot be composed with ;`,
        source: spelling,
      }]);
    });

    it.each([
      ['glyph.insertPart(0, XK/Xa)', '!K!/!a!;B313;B81', (b) => b.glyph(0).insertPart(0, 'XK/Xa')],
      ['glyph.replacePart(0, XK/Xa)', '!K!/!a!;B81', (b) => b.glyph(0).replacePart(0, 'XK/Xa')],
      ['part.replace(XK/Xa)', 'B313;!K!/!a!', (b) => b.glyph(0).part(1).replace('XK/Xa')],
      ['builder.addPart(XK/Xa)', 'B313;B81;!K!/!a!', (b) => b.addPart('XK/Xa')],
    ])('saves the word %s refuses with no X code', (_call, saved, edit) => {
      const held = edited('B313;B81', edit);

      expect(held.toString()).toBe(saved);
      expect(held.toString({ preserve: true })).toBe(saved);
    });
  });
});
