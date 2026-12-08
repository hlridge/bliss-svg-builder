import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that a word of letters is one thing however it is spelled and by
 * whichever road it is built: an inline text, an X run, letters written one
 * by one in either spelling or mixed, letter characters, calls of the API,
 * a composition object and a definition all give the same tree, the same
 * picture and the same saves.
 *
 * Covers:
 * - Every way to write a word beside its text spelling: the picture, the
 *   default and `preserve` saves as a string and as JSON, the deep save, the
 *   warnings, and what each character reports and where it stands.
 * - The word with what is written around it: an option on one letter or on
 *   the first, a position, a head designation, a `;;` indicator, a caption,
 *   kerning, the letter spacing options, a neighbouring Bliss character and
 *   a second word; a hyphen, a mark and a space among the letters.
 * - A letter as a part and a part on a letter; a word a part is composed
 *   onto, refused the same in both spellings.
 * - Each text spelling saving as itself.
 * - The letter characters `B29` to `B80` among the letters: the same but for
 *   the name the `preserve` saves keep.
 * - The API: the same word put together by `addGlyph()`, `insertGlyph()`,
 *   `addGroup()`, `replaceGroup()`, `replace()`, `remove()`,
 *   `replacePart()`, `setOptions()`, `addPart()` and `merge()`.
 * - A composition object naming X codes or holding texts, as a run or letter
 *   by letter, and a bare name whose code string is either spelling.
 *
 * Does NOT cover:
 * - A letter with no built-in shape written apart from its neighbours
 *   (`!K!/!λ!` beside `!Kλ!`): such a run is one character until its letters
 *   are placed inside a run a font draws; only the X spellings of it are
 *   held to its text here.
 * - Which text an X string is written as, see `bliss-x-spelling.test.js`.
 * - What never was an X run (`Xa5`, `X-`), see
 *   `BlissSVGBuilder.x-written-strings.test.js`.
 * - The letter characters one by one, see
 *   `BlissSVGBuilder.letter-characters.test.js`.
 * - A typed glyph of letters, see `BlissSVGBuilder.letter-glyphs.test.js`.
 *
 * The cases are it.each tables (the guide's sanctioned inline-table form),
 * one row a spelling or a road, which takes the file past the ~30-test soft cap.
 */

// What each character reports of itself and where it stands, in order.
const charactersOf = (builder) => {
  const characters = [];
  builder.traverse((element) => {
    if (element.level === 2) {
      characters.push([element.codeName, element.char, element.isText, element.isHeadGlyph, element.x, element.width]);
    }
  });
  return characters;
};

// What a builder draws, saves and reports, whatever names it was written with.
const shown = (builder) => ({
  svg: builder.svgCode,
  string: builder.toString(),
  json: builder.toJSON(),
  warnings: builder.warnings,
  characters: charactersOf(builder),
});

// The same, with the saves that keep a name and the deep save.
const shownInFull = (builder) => ({
  ...shown(builder),
  preserveString: builder.toString({ preserve: true }),
  preserveJson: builder.toJSON({ preserve: true }),
  deep: builder.toJSON({ deep: true }),
});

// The builder a call leaves, started from a string.
const edited = (start, edit) => {
  const builder = new BlissSVGBuilder(start);
  edit(builder);
  return builder;
};

// A composition object of one word holding the given characters.
const word = (...glyphs) => ({ groups: [{ glyphs }] });

// One character for each letter, named by an X code or holding a text.
const xCharacters = (letters) => [...letters].map((letter) => ({ parts: [{ codeName: `X${letter}` }], codeName: `X${letter}` }));
const textCharacters = (letters) => [...letters].map((letter) => ({ parts: [{ text: letter }] }));

// [the text spelling, another way to write the same]
const SPELLINGS = [
  ['!Karl!', 'XKarl'],
  ['!Karl!', 'XK/Xa/Xr/Xl'],
  ['!Karl!', '!K!/!a!/!r!/!l!'],
  ['!Karl!', '!Ka!/Xrl'],
  ['!Karl!', 'XK/!arl!'],
  ['!Karl!', '!Ka!/!rl!'],
  ['!K!/[color=red]!a!/!rl!', 'XK/[color=red]Xa/Xrl'],
  ['!K!/[color=red]!a!/!rl!', '!K!/[color=red]Xa/!r!/!l!'],
  ['!K!/[color=red]!a!/!rl!', 'XK/[color=red]!a!/Xr/Xl'],
  ['!Anna-Karin!', 'XAnna-Karin'],
  ['!Anna-Karin!', '!Anna!/!-!/!Karin!'],
  ['!Anna-Karin!', '!A!/!n!/!n!/!a!/!-!/!K!/!a!/!r!/!i!/!n!'],
  ['!Anna-Karin!', 'XAnna/!-!/XKarin'],
  ['!λμ!', 'Xλμ'],
  ['!λμ!', 'Xλ/Xμ'],
  ['!Kλ!', 'XKλ'],
  ['!Kλ!', 'XK/Xλ'],
  ['!Karl!;B81', 'XKarl;B81'],
  ['!a!;B81', 'Xa;B81'],
  ['!a!', 'Xa'],
  ["!don't!", "!d!/!o!/!n!/!'!/!t!"],
  ["!don't!", "Xdon/!'!/Xt"],
  ['!a.b!', '!a!/!.!/!b!'],
  ['!a.b!', 'Xa/!.!/Xb'],
  ['!Hi there!', '!Hi!/! !/!there!'],
  ['!Hi there!', 'XHi/! !/Xthere'],
  ['[color=red]!K!/!arl!', '[color=red]XKarl'],
  ['[color=red]!K!/!arl!', '[color=red]XK/Xa/Xr/Xl'],
  ['[color=red]!Karl!', '[color=red]!K!/[color=red]!a!/[color=red]!r!/[color=red]!l!'],
  ['!Kar!/!l!:2,3', 'XKarl:2,3'],
  ['!Kar!/!l!:2,3', 'XK/Xa/Xr/Xl:2,3'],
  ['!Karl!^', 'XKarl^'],
  ['!Karl!^', '!Kar!/!l!^'],
  ['!Karl!^', 'XK/Xa/Xr/Xl^'],
  ['!Karl!;;B81', 'XKarl;;B81'],
  ['!Karl!;;B81', '!K!/!a!/!r!/!l!;;B81'],
  ['!Karl!{hi}', 'XKarl{hi}'],
  ['!Karl!{hi}', '!K!/!a!/!r!/!l!{hi}'],
  ['H;!a!', 'H;Xa'],
  ['!a!;!b!:3,0', 'Xa;Xb:3,0'],
  ['B313/!Karl!//!Anna!/B291', 'B313/XKarl//XAnna/B291'],
  ['B313/!Karl!//!Anna!/B291', 'B313/!K!/!a!/!r!/!l!//XA/Xn/Xn/Xa/B291'],
  ['!A!/RK:-1/!V!', 'XA/RK:-1/XV'],
  ['!AV!', 'XAV'],
  ['!AV!', 'XA/XV'],
  ['!AV!', '!A!/!V!'],
  ['[letter-space=1]||!Karl!', '[letter-space=1]||XKarl'],
  ['[letter-space=1]||!Karl!', '[letter-space=1]||XK/Xa/Xr/Xl'],
  ['[letter-space=1]||!Karl!', '[external-glyph-space=1.7640449438202248]||XKarl'],
];

// [the text spelling, the same with letter characters among the letters]
const WITH_LETTER_CHARACTERS = [
  ['!Karl!', 'B65/B29/B46/B40'],
  ['!Karl!', 'B65/Xarl'],
  ['!Karl!', 'XKar/B40'],
  ['!K!/[color=red]!a!/!rl!', 'B65/[color=red]B29/B46/B40'],
  ['[color=red]!K!/!arl!', '[color=red]B65/B29/B46/B40'],
  ['!Karl!^', 'B65/B29/B46/B40^'],
  ['!Karl!;;B81', 'B65/B29/B46/B40;;B81'],
  ['B313/!Karl!//!Anna!/B291', 'B313/B65/B29/B46/B40//B55/B42/B42/B29/B291'],
  ['!A!/RK:-1/!V!', 'B55/RK:-1/B76'],
  ['!AV!', 'B55/B76'],
];

describe('BlissSVGBuilder letter spellings', () => {
  describe('when the same word is written another way', () => {
    it.each(SPELLINGS)('gives for %s what %s gives, in every save', (text, written) => {
      expect(shownInFull(new BlissSVGBuilder(written))).toEqual(shownInFull(new BlissSVGBuilder(text)));
    });

    it.each([...new Set(SPELLINGS.map(([text]) => text))].filter((text) => !text.endsWith(';B81') || text === '!a!;B81'))(
      'saves %s as it is written',
      (text) => {
        expect(new BlissSVGBuilder(text).toString()).toBe(text);
      },
    );

    it('refuses a word a part is composed onto in the same words in both spellings', () => {
      const [warning] = new BlissSVGBuilder('XKarl;B81').warnings;
      expect(warning.code).toBe('WORD_AS_PART');
      expect(warning.source).toBe('!Karl!');
    });
  });

  describe('when letter characters stand among the letters', () => {
    it.each(WITH_LETTER_CHARACTERS)('gives for %s what %s gives, but for the names kept under preserve', (text, written) => {
      expect(shown(new BlissSVGBuilder(written))).toEqual(shown(new BlissSVGBuilder(text)));
    });
  });

  describe('when the same word is put together through the API', () => {
    it.each([
      ['!Karl!', 'addGlyph() with X codes', () => edited('XK', (b) => { b.addGlyph('Xa'); b.addGlyph('Xr'); b.addGlyph('Xl'); })],
      ['!Karl!', 'addGlyph() with texts', () => edited('!K!', (b) => { b.addGlyph('!a!'); b.addGlyph('!r!'); b.addGlyph('!l!'); })],
      ['!Karl!', 'addGroup() of an X run on an empty builder', () => edited('', (b) => b.addGroup('XKarl'))],
      ['!Karl!', 'addGroup() of a text on an empty builder', () => edited('', (b) => b.addGroup('!Karl!'))],
      ['!Karl!', 'replaceGroup() with an X run', () => edited('B313', (b) => b.replaceGroup(0, 'XKarl'))],
      ['!Karl!', 'insertGlyph() of an X code into a text', () => edited('!Krl!', (b) => b.group(0).insertGlyph(1, 'Xa'))],
      ['!Karl!', 'insertGlyph() of a text into an X run', () => edited('XKrl', (b) => b.group(0).insertGlyph(1, '!a!'))],
      ['!Karl!', 'replace() of a letter by an X code', () => edited('!Kxrl!', (b) => b.glyph(1).replace('Xa'))],
      ['!Karl!', 'remove() of a letter', () => edited('XKaxrl', (b) => b.glyph(2).remove())],
      ['!Karl!', 'replacePart() of a letter by an X code', () => edited('XKxrl', (b) => b.glyph(1).replacePart(0, 'Xa'))],
      ['!K!/[color=red]!a!/!rl!', 'setOptions() on a letter of an X run', () => edited('XKarl', (b) => b.glyph(1).setOptions({ color: 'red' }))],
      ['!K!/[color=red]!a!/!rl!', 'setOptions() on a letter of a text', () => edited('!Karl!', (b) => b.glyph(1).setOptions({ color: 'red' }))],
      ['!a!;B81', 'addPart() on an X letter', () => edited('Xa', (b) => b.glyph(0).addPart('B81'))],
      ['!a!;B81', 'addPart() on a text letter', () => edited('!a!', (b) => b.glyph(0).addPart('B81'))],
      ['H;!a!', 'addPart() of an X code', () => edited('H', (b) => b.addPart('Xa'))],
      ['H;!a!', 'addPart() of a text', () => edited('H', (b) => b.addPart('!a!'))],
      ['!Karl!//!Anna!', 'addGroup() of an X run after a text', () => edited('!Karl!', (b) => b.addGroup('XAnna'))],
      ['!Karl!//!Anna!', 'merge() of an X run into a text', () => edited('!Karl!', (b) => b.merge(new BlissSVGBuilder('XAnna')))],
    ])('gives for %s what %s leaves, in every save', (text, _road, build) => {
      expect(shownInFull(build())).toEqual(shownInFull(new BlissSVGBuilder(text)));
    });

    it('gives the word with letter characters added one by one, but for the names kept under preserve', () => {
      const builder = edited('B65', (b) => { b.addGlyph('B29'); b.addGlyph('B46'); b.addGlyph('B40'); });
      expect(shown(builder)).toEqual(shown(new BlissSVGBuilder('!Karl!')));
      expect(builder.toString({ preserve: true })).toBe('B65/B29/B46/B40');
    });

    it('refuses a word handed where one character is added, in either spelling', () => {
      expect(() => new BlissSVGBuilder('B313').addGlyph('XKarl')).toThrow(/produced 4 glyphs/);
      expect(() => new BlissSVGBuilder('B313').addGlyph('!Karl!')).toThrow(/produced 4 glyphs/);
    });
  });

  describe('when the same word is read from a composition object', () => {
    it.each([
      ['!Karl!', 'a part named by an X run', word({ parts: [{ codeName: 'XKarl' }] })],
      ['!Karl!', 'characters named by X codes', word(...xCharacters('Karl'))],
      ['!Karl!', 'a part holding the whole text', word({ parts: [{ text: 'Karl' }] })],
      ['!Karl!', 'characters holding one letter each', word(...textCharacters('Karl'))],
      ['!Karl!^', 'characters named by X codes, the last one the head', word(...xCharacters('Kar'), { ...xCharacters('l')[0], isHeadGlyph: true })],
      ['!Anna-Karin!', 'a part named by an X run with a hyphen', word({ parts: [{ codeName: 'XAnna-Karin' }] })],
    ])('gives for %s what %s gives, in every save', (text, _road, object) => {
      expect(shownInFull(new BlissSVGBuilder(object))).toEqual(shownInFull(new BlissSVGBuilder(text)));
    });

    it('gives the word from parts naming letter characters, but for the names kept under preserve', () => {
      const builder = new BlissSVGBuilder(word(...['B65', 'B29', 'B46', 'B40'].map((code) => ({ parts: [{ codeName: code }] }))));
      expect(shown(builder)).toEqual(shown(new BlissSVGBuilder('!Karl!')));
      expect(builder.toString({ preserve: true })).toBe('B65/B29/B46/B40');
    });
  });

  describe('when a bare name stands for the word', () => {
    beforeAll(() => {
      BlissSVGBuilder.define({
        LS_NAMED_RUN: { codeString: 'XKarl' },
        LS_NAMED_TEXT: { codeString: '!Karl!' },
        LS_NAMED_APART: { codeString: 'XK/Xa/Xr/Xl' },
      });
    });
    afterAll(() => {
      for (const name of ['LS_NAMED_RUN', 'LS_NAMED_TEXT', 'LS_NAMED_APART']) BlissSVGBuilder.removeDefinition(name);
    });

    it.each([['LS_NAMED_RUN'], ['LS_NAMED_TEXT'], ['LS_NAMED_APART']])('gives for %s the word, in the default saves', (name) => {
      expect(shown(new BlissSVGBuilder(name))).toEqual(shown(new BlissSVGBuilder('!Karl!')));
    });

    it('stores the three code strings as the same word, two of them as one text', () => {
      expect(BlissSVGBuilder.getDefinition('LS_NAMED_RUN').codeString).toBe('!Karl!');
      expect(BlissSVGBuilder.getDefinition('LS_NAMED_TEXT').codeString).toBe('!Karl!');
      expect(BlissSVGBuilder.getDefinition('LS_NAMED_APART').codeString).toBe('!K!/!a!/!r!/!l!');
    });
  });
});
