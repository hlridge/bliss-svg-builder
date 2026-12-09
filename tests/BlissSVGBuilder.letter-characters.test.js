import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that the built-in letter characters are the texts they name: `B29` to
 * `B80` are the letters a to z and A to Z, each the one-letter text in every
 * way but its `preserve` save, and the two alphabet characters `B118` and
 * `B972` are three letters as parts of one character.
 *
 * Covers:
 * - Each of `B29` to `B80`: what `getDefinition()` answers, and the tree,
 *   the picture, the saves and the warnings of the one-letter text.
 * - A letter character beside a letter, a text, another letter character and
 *   a Bliss character, with an option, a position, a head designation, a
 *   caption, kerning and a word-level indicator, and as a later part.
 * - The same through `addGlyph()` and `addPart()`.
 * - The `preserve` saves keeping the B-code and reloading to the same picture.
 * - `B118` and `B972`: their code strings, the letters they hold as parts,
 *   their saves, an option reaching all three letters.
 * - A part composed onto a letter character by its name (`B29;B81`), which
 *   stays refused: the name stands for a code string, not a character.
 * - A custom name for a letter character.
 *
 * Does NOT cover:
 * - `B118` and `B972` drawing as their letters written as a run, see
 *   `BlissSVGBuilder.alphabet-characters.test.js`.
 * - A `preserve` save of an older library that names a letter character, see
 *   `BlissSVGBuilder.x-object-input.test.js`.
 * - A typed glyph made of letters, a copy of `B118` among them, see
 *   `BlissSVGBuilder.letter-glyphs.test.js`.
 * - The letter characters refusing `define()`, `patchDefinition()` and
 *   `removeDefinition()`, see `BlissSVGBuilder.define-hardening.test.js`.
 *
 * The cases are it.each tables (the guide's sanctioned inline-table form),
 * one row a letter character, which takes the file past the ~30-test soft cap.
 */

const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz';
const LETTER_CHARACTERS = [...LOWERCASE, ...LOWERCASE.toUpperCase()]
  .map((letter, index) => [`B${29 + index}`, letter]);

// What a builder draws, saves and reports.
const shown = (input) => {
  const builder = new BlissSVGBuilder(input);
  return {
    svg: builder.svgCode,
    string: builder.toString(),
    json: builder.toJSON(),
    warnings: builder.warnings,
  };
};

// What the first character of a drawing reports about itself.
const firstCharacter = (input) => {
  const glyph = new BlissSVGBuilder(input).glyph(0);
  return {
    codeName: glyph.codeName,
    char: glyph.char,
    isText: glyph.isText,
    isExternalGlyph: glyph.isExternalGlyph,
    isBlissGlyph: glyph.isBlissGlyph,
  };
};

// The parts a character holds, as the deep save writes them.
const deepParts = (input) => new BlissSVGBuilder(input).toJSON({ deep: true }).groups[0].glyphs[0].parts[0].parts;

describe('BlissSVGBuilder letter characters', () => {
  describe('when a letter character is asked for its definition', () => {
    it.each(LETTER_CHARACTERS)('answers %s as a built-in name for the text of %s', (code, letter) => {
      expect(BlissSVGBuilder.getDefinition(code)).toEqual({ codeString: `!${letter}!`, type: 'bare', isBuiltIn: true });
    });
  });

  describe('when a letter character is written alone', () => {
    it.each(LETTER_CHARACTERS)('draws, saves and reports %s as the text of %s', (code, letter) => {
      expect(shown(code)).toEqual(shown(`!${letter}!`));
    });

    it.each(LETTER_CHARACTERS)('reports %s as the letter %s with no code name', (code, letter) => {
      expect(firstCharacter(code)).toEqual({
        codeName: '', char: letter, isText: true, isExternalGlyph: true, isBlissGlyph: false,
      });
    });

    it.each(LETTER_CHARACTERS)('keeps the name %s in the preserve saves', (code) => {
      const builder = new BlissSVGBuilder(code);
      expect(builder.toString({ preserve: true })).toBe(code);
      expect(builder.toJSON({ preserve: true }).groups[0].glyphs[0].parts[0].codeName).toBe(code);
    });
  });

  describe('when a letter character stands in a word', () => {
    it.each([
      ['B29/Xb', '!ab!'],
      ['Xb/B29', '!ba!'],
      ['B29/B30', '!ab!'],
      ['B29/B29', '!aa!'],
      ['B29/!bc!', '!abc!'],
      ['B65/B29/B46/B40', '!Karl!'],
      ['B55/B76', '!AV!'],
      ['B313/B29', 'B313/!a!'],
      ['B29/B313', '!a!/B313'],
      ['B29//B313', '!a!//B313'],
      ['[color=red]B29/B30', '[color=red]!a!/!b!'],
      ['B29:2,0/B30', '!a!:2,0/!b!'],
      ['B29^/B291', '!a!^/B291'],
      ['B29{hi}', '!a!{hi}'],
      ['B29/RK:-1/B30', '!a!/RK:-1/!b!'],
      ['B29;;B81', '!a!;;B81'],
      ['B291;B29', 'B291;!a!'],
      ['B291;B29:3,0', 'B291;!a!:3,0'],
    ])('draws, saves and reports %s as %s', (written, text) => {
      expect(shown(written)).toEqual(shown(text));
    });

    it.each([
      ['B29/Xb', 'B29/!b!'],
      ['Xb/B29', '!b!/B29'],
      ['B65/B29/B46/B40', 'B65/B29/B46/B40'],
      ['B291;B29', 'B291;B29'],
    ])('saves %s as %s under preserve', (written, saved) => {
      expect(new BlissSVGBuilder(written).toString({ preserve: true })).toBe(saved);
    });

    it.each([
      ['B29/Xb'], ['Xb/B29'], ['B29/B29'], ['B65/B29/B46/B40'], ['B55/B76'], ['B313/B29'], ['B291;B29'],
    ])('reloads %s from each of its saves to the same picture', (written) => {
      const builder = new BlissSVGBuilder(written);
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON()).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON({ deep: true })).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toString({ preserve: true })).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON({ preserve: true })).svgCode).toBe(builder.svgCode);
    });
  });

  describe('when a letter character is added through the API', () => {
    it('adds B29 after a text as the next letter of its run', () => {
      const builder = new BlissSVGBuilder('!ab!');
      builder.addGlyph('B29');
      expect(builder.toString()).toBe('!aba!');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('!aba!').svgCode);
    });

    it('adds B29 as a part of a Bliss character as the letter is added', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.addPart('B29');
      expect(builder.toString()).toBe('B313;!a!');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B313;!a!').svgCode);
    });
  });

  describe('when a part is composed onto a letter character by its name', () => {
    // note: `B29` is a name that stands for a code string, and `;` composes
    // onto a character, not onto such a name; `!a!;B81` is the spelling that draws
    it('reports the indicator as misplaced and draws the letter alone', () => {
      const builder = new BlissSVGBuilder('B29;B81');
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([
        ['MISPLACED_CHARACTER_INDICATOR', 'B29'],
      ]);
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B29').svgCode);
    });
  });

  describe('when an alphabet character is asked for its definition', () => {
    it.each([
      ['B118', '!a!;!b!:3.1994382,0;!c!:6.3988764,0'],
      ['B972', '!A!;!B!:3.8370787;!C!:7.6741573'],
    ])('answers %s as a built-in glyph of three letters, %s', (code, codeString) => {
      expect(BlissSVGBuilder.getDefinition(code)).toEqual({
        codeString, glyphCode: code, isBlissGlyph: true, type: 'glyph', isBuiltIn: true,
      });
    });
  });

  describe('when an alphabet character is drawn', () => {
    it('holds the letters of B118 as three text parts at their stated places', () => {
      expect(deepParts('B118')).toEqual([
        { text: 'a' }, { text: 'b', x: 3.1994382, y: 0 }, { text: 'c', x: 6.3988764, y: 0 },
      ]);
    });

    it('holds the letters of B972 as three text parts at their stated places', () => {
      expect(deepParts('B972')).toEqual([
        { text: 'A' }, { text: 'B', x: 3.8370787 }, { text: 'C', x: 7.6741573 },
      ]);
    });

    it.each([['B118'], ['B972']])('reports %s as one Bliss character under its own name', (code) => {
      expect(firstCharacter(code)).toEqual({
        codeName: code, char: '', isText: false, isExternalGlyph: false, isBlissGlyph: true,
      });
    });

    it.each([['B118'], ['B972']])('saves %s by its name with no warning', (code) => {
      const builder = new BlissSVGBuilder(code);
      expect(builder.warnings).toEqual([]);
      expect(builder.toString()).toBe(code);
      expect(builder.toJSON().groups[0].glyphs).toEqual([{ parts: [{ codeName: code }], codeName: code }]);
    });

    it.each([['B118'], ['B972']])('colours all three letters of [color=red]%s', (code) => {
      const svg = new BlissSVGBuilder(`[color=red]${code}`).svgCode;
      // the three letters are one path
      expect(svg.match(/<path stroke="none"[^>]*>/g)).toHaveLength(1);
      const [, red] = svg.match(/<path stroke="none" fill="red" d="([^"]*)"\/>/);
      expect(red).toBe(new BlissSVGBuilder(code).svgCode.match(/<path stroke="none" fill="#000000" d="([^"]*)"\/>/)[1]);
    });

    it.each([
      ['B118/Xa'], ['Xa/B118'], ['B118;B81'], ['B118;;B81'], ['B972/B313'], ['B313;B118'],
    ])('reloads %s from each of its saves to the same picture', (written) => {
      const builder = new BlissSVGBuilder(written);
      expect(builder.warnings).toEqual([]);
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON()).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON({ deep: true })).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toString({ preserve: true })).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON({ preserve: true })).svgCode).toBe(builder.svgCode);
    });
  });

  describe('when a custom name stands for a letter character', () => {
    beforeAll(() => {
      BlissSVGBuilder.define({ LC_NAMED_A: { codeString: 'B29' } });
    });
    afterAll(() => {
      BlissSVGBuilder.removeDefinition('LC_NAMED_A');
    });

    it('draws, saves and reports the name beside a letter as the text', () => {
      expect(shown('LC_NAMED_A/Xb')).toEqual(shown('!ab!'));
    });

    it('keeps the custom name in the preserve save', () => {
      expect(new BlissSVGBuilder('LC_NAMED_A/Xb').toString({ preserve: true })).toBe('LC_NAMED_A/!b!');
    });
  });
});
