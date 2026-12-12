import { describe, it, expect, beforeAll } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins how the letters of a text are saved and read back: neighbouring
 * letters of a word are written as one text, and a composition object is read
 * as the same letters a string gives.
 *
 * Covers:
 * - `toString()`: letters with the same bracket and position written as one
 *   `!...!`, however they were written; a letter with a place of its own, a
 *   kerning marker, a head mark or a further part written where it reads back
 *   as itself.
 * - Letters written apart where the joined text would read back as other
 *   letters (a closing mark, two letters that join into one, a letter with no
 *   built-in shape).
 * - A letter written by a name a `preserve` save keeps.
 * - Object input: a whole text in one part read as its letters, with what
 *   stands on the character and on the part going where a string puts it; one
 *   letter read in a later part and inside a part; several letters there
 *   refused as a string refuses them.
 *
 * Does NOT cover:
 * - The tree a written text makes, see `BlissSVGBuilder.text-letters.test.js`.
 * - A caption block after a text, see `BlissSVGBuilder.caption-saves.test.js`.
 * - The same laws for generated texts, see
 *   `BlissSVGBuilder.text-letter-saves.property.test.js`.
 * - A text that has no spelling handed over in an object, see
 *   `BlissSVGBuilder.inline-text-storage.test.js`.
 * - Letters typed as X codes, which keep their own save until they are read
 *   as texts, see `BlissSVGBuilder.x-run-characters.test.js`.
 */

const LAMBDA = 'λ';
const CARRIAGE_RETURN = '\r';
const LINE_FEED = '\n';

const build = (input) => new BlissSVGBuilder(input);
const bothSaves = (input) => [build(input).toString(), build(input).toString({ preserve: true })];
const reportsOf = (input) => build(input).warnings.map(({ code, source }) => ({ code, source }));
const lettersOf = (input) => build(input).groups.flatMap((group) => group.children).map((character) => character.char);
const wordOf = (...glyphs) => ({ groups: [{ glyphs }] });
// A save read back: what it stores and what it draws.
const readBack = (saved) => [build(saved).toJSON(), build(saved).svgCode];
const shownBy = (input) => [build(input).toJSON(), build(input).svgCode];

describe('BlissSVGBuilder text letter saves', () => {
  describe('when the letters of a word hold the same options', () => {
    it.each([
      ['!Karl!'],
      ['B513/!Karl!'],
      ['!Hi there!'],
      ["!don't!"],
      ['[color=red]!Karl!'],
      ['[color=red]>!Karl!'],
      ['[y=3]!Karl!'],
      ['!ab!:,3'],
      ['RK:-1/!Karl!'],
      ['!Karl!^'],
      ['!Karl!;;B81'],
      ['!Karl!{hi}'],
      ['!ab!//!cd!'],
      ['!ab!/B313/!cd!'],
    ])('writes %s as it was written, in both saves', (input) => {
      expect(bothSaves(input)).toEqual([input, input]);
      expect(reportsOf(input)).toEqual([]);
    });

    it.each([
      ['!K!/!a!/!r!/!l!', '!Karl!'],
      ['!Ka!/!rl!', '!Karl!'],
      ['[color=red]!Ka!/[color=red]!rl!', '[color=red]!Karl!'],
      ['[color=red]>!a!/[color=red]>!b!', '[color=red]>!ab!'],
      ['!a!:,3/!b!:,3', '!ab!:,3'],
    ])('writes %s as the one text %s', (input, saved) => {
      expect(bothSaves(input)).toEqual([saved, saved]);
    });

    it('reads the joined text back as the letters it was written from', () => {
      expect(readBack(build('!K!/!a!/!r!/!l!').toString())).toEqual(shownBy('!K!/!a!/!r!/!l!'));
    });

    it('writes one text where the options are left out of the save', () => {
      expect(build('!K!/[color=red]!a!/!rl!').toString({ omitOptions: true })).toBe('!Karl!');
    });
  });

  describe('when a letter holds what its neighbours do not', () => {
    it.each([
      ['!K!/[color=red]!a!/!rl!'],
      ['!Ka!/[color=red]>!r!/!l!'],
      ['!Ka!^/!rl!'],
      ['!K!/RK:-1/!arl!'],
      ['!K!/AK:3/!arl!'],
      ['!a!/!b!;B81/!cd!'],
      ['!ab!:,3/!cd!'],
      ['[y=3]!ab!/!cd!'],
      // each of these names or places its own letter: written once before a
      // text it would stay on the first letter alone
      ['[x=2]!a!/[x=2]!b!'],
      ['!a!:2/!b!:2'],
      ['[id=n]!a!/[id=n]!b!'],
      ['[id=n]>!a!/[id=n]>!b!'],
    ])('writes %s as it was written', (input) => {
      expect(bothSaves(input)).toEqual([input, input]);
    });

    it.each([
      // an x is the blank before the block: it stays on the letter that holds it
      ['[x=2]!Karl!', '[x=2]!K!/!arl!'],
      ['!Karl!:2,3', '!K!:2,3/!arl!:,3'],
      ['[x=2;color=red]!Karl!', '[x=2;color=red]!K!/[color=red]!arl!'],
      ['[x=2]>!Karl!', '!K!:2/!arl!'],
      ['!K!/[x=2]!a!/!rl!', '!K!/[x=2]!a!/!rl!'],
      ['[id=n]!Karl!', '[id=n]!K!/!arl!'],
    ])('writes %s as %s, which reads back as the same letters', (input, saved) => {
      expect(build(input).toString()).toBe(saved);
      expect(readBack(saved)).toEqual(shownBy(input));
    });

    it('ends a text at the letter that is the head', () => {
      expect(build('!K!/!a!^/!r!/!l!').toString()).toBe('!Ka!^/!rl!');
    });

    it('starts a text at a letter with a kerning marker', () => {
      expect(build('!K!/!a!/RK:-1/!r!/!l!').toString()).toBe('!Ka!/RK:-1/!rl!');
    });
  });

  describe('when the joined text would read back as other letters', () => {
    it('writes the head mark after the last of the texts a run is written as', () => {
      expect(build('!a!/!!!/!/!^').toString()).toBe('!a!!/!/!^');
      expect(readBack('!a!!/!/!^')).toEqual(shownBy('!a!/!!!/!/!^'));
    });

    it('ends a text before a letter that would close it early', () => {
      // "!a!/!" would close after the a
      expect(lettersOf('!a!/!!!/!/!')).toEqual(['a', '!', '/']);
      expect(build('!a!/!!!/!/!').toString()).toBe('!a!!/!/!');
      expect(readBack('!a!!/!/!')).toEqual(shownBy('!a!/!!!/!/!'));
    });

    it('keeps two letters apart that a reader takes for one when joined', () => {
      const input = `!a!/!${CARRIAGE_RETURN}!/!${LINE_FEED}!/!b!`;
      expect(lettersOf(input)).toEqual(['a', CARRIAGE_RETURN, LINE_FEED, 'b']);
      expect(build(input).toString()).toBe(`!a${CARRIAGE_RETURN}!/!${LINE_FEED}b!`);
      expect(readBack(build(input).toString())).toEqual(shownBy(input));
    });

    it('joins a letter with no built-in shape to its neighbours: the text reads back as the same letters', () => {
      const input = `!ab!/!${LAMBDA}!/!cd!`;
      expect(build(input).toString()).toBe(`!ab${LAMBDA}cd!`);
      expect(build(input).toJSON().groups[0].glyphs).toHaveLength(5);
      expect(readBack(build(input).toString())).toEqual(shownBy(input));
    });

    it('joins a text with a letter that has no built-in shape to the letters after it, one character a letter', () => {
      const input = `!K${LAMBDA}!/!ab!`;
      expect(build(input).toString()).toBe(`!K${LAMBDA}ab!`);
      expect(build(input).toJSON().groups[0].glyphs).toHaveLength(4);
      expect(readBack(build(input).toString())).toEqual(shownBy(input));
    });
  });

  describe('when a letter is written by a name', () => {
    beforeAll(() => {
      BlissSVGBuilder.define({
        TLSLETTER: { type: 'glyph', codeString: '!a!' },
        TLSALIAS: { codeString: '!a!' },
      });
    });

    it('joins the letter the name draws in the default save', () => {
      expect(build('TLSLETTER/!b!').toString()).toBe('!ab!');
      expect(build('!ab!').svgCode).toBe(build('TLSLETTER/!b!').svgCode);
    });

    it('keeps the name apart in the save that keeps names', () => {
      expect(build('TLSLETTER/!bc!').toString({ preserve: true })).toBe('TLSLETTER/!bc!');
      expect(build('!c!/TLSLETTER/!b!').toString({ preserve: true })).toBe('!c!/TLSLETTER/!b!');
    });

    it('joins the letter of a bare name in the default save and keeps the name in the save that keeps names, as a name for any one code', () => {
      expect(bothSaves('TLSALIAS/!b!')).toEqual(['!ab!', 'TLSALIAS/!b!']);
    });
  });

  describe('when a composition object holds a whole text in one part', () => {
    it('reads it as one character a letter, as the same text written in a string', () => {
      const builder = build(wordOf({ parts: [{ text: 'Karl' }] }));
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON()).toEqual(build('!Karl!').toJSON());
      expect(builder.toJSON().groups[0].glyphs).toEqual([
        { parts: [{ text: 'K' }] }, { parts: [{ text: 'a' }] }, { parts: [{ text: 'r' }] }, { parts: [{ text: 'l' }] },
      ]);
      expect(builder.svgCode).toBe(build('!Karl!').svgCode);
      expect(builder.toString()).toBe('!Karl!');
    });

    it('reads it among other characters and words', () => {
      const builder = build({ groups: [
        { glyphs: [{ codeName: 'B513', parts: [{ codeName: 'B513' }] }, { parts: [{ text: 'ab' }] }, { parts: [{ text: 'cd' }] }] },
        { glyphs: [{ parts: [{ codeName: 'TSP' }] }] },
        { glyphs: [{ parts: [{ text: 'ef' }] }] },
      ] });
      expect(builder.toString()).toBe('B513/!abcd!//!ef!');
      expect(builder.toJSON()).toEqual(build('B513/!abcd!//!ef!').toJSON());
    });

    it('puts an option of the character on every letter', () => {
      const builder = build(wordOf({ options: { color: 'red' }, parts: [{ text: 'ab' }] }));
      expect(builder.toJSON()).toEqual(build('[color=red]!ab!').toJSON());
      expect(builder.svgCode).toBe(build('[color=red]!ab!').svgCode);
    });

    it('keeps what names or places one thing on the first letter', () => {
      const builder = build(wordOf({
        x: 2, y: 3, key: 'k', options: { color: 'red', id: 'n', relativeKerning: -1 }, parts: [{ text: 'abc' }],
      }));
      const written = build('RK:-1/[x=2;y=3;key=k;id=n;color=red]!abc!');
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON()).toEqual(written.toJSON());
      expect(builder.svgCode).toBe(written.svgCode);
      expect(builder.groups[0].children.map((character) => character.key === 'k')).toEqual([true, false, false]);
    });

    it('reads a position written in the options as one written beside them', () => {
      const builder = build(wordOf({ options: { x: 2, y: 3 }, parts: [{ text: 'ab' }] }));
      expect(builder.toJSON()).toEqual(build('[x=2;y=3]!ab!').toJSON());
    });

    it.each([
      ['beside the options, as text', { y: '3', parts: [{ text: 'ab' }] }],
      ['in the options', { options: { y: 3 }, parts: [{ text: 'ab' }] }],
    ])('puts a y written %s on every letter', (_label, character) => {
      expect(build(wordOf(character)).toJSON()).toEqual(build('[y=3]!ab!').toJSON());
    });

    it.each([
      ['beside the character\'s options', { y: 'abc', parts: [{ text: 'ab' }] }],
      ['in the character\'s options', { options: { y: 'abc' }, parts: [{ text: 'ab' }] }],
      ['beside the part\'s options', { parts: [{ text: 'ab', y: 'abc' }] }],
      ['in the part\'s options', { parts: [{ text: 'ab', options: { y: 'abc' } }] }],
    ])('reports a y that is no number once where it is written %s', (_label, character) => {
      const builder = build(wordOf(character));
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toEqual([{ code: 'MALFORMED_COORDINATES', source: 'y=abc' }]);
      expect(builder.toString()).toBe('!ab!');
    });

    it('reports a y written twice once, and takes the one in the options on every letter', () => {
      const builder = build(wordOf({ y: 3, options: { y: 4 }, parts: [{ text: 'ab' }] }));
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toEqual([{ code: 'MULTIPLE_POSITION_VALUES', source: 'y=3' }]);
      expect(builder.toString()).toBe('[y=4]!ab!');
    });

    it('puts a transient option of the character on every letter, less what names one thing', () => {
      const builder = build(wordOf({ transientOptions: { color: 'red', id: 'n' }, parts: [{ text: 'ab' }] }));
      expect(builder.svgCode).toBe(build('[color=red;id=n]!ab!').svgCode);
      expect(builder.svgCode.match(/id="n"/g)).toHaveLength(1);
      expect(builder.toString()).toBe('!ab!');
    });

    it('moves the block by a position on the part, and puts its options on every letter', () => {
      const builder = build(wordOf({ parts: [{ text: 'ab', x: 2, y: 3, options: { color: 'red' } }] }));
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON()).toEqual(build('[color=red]>!ab!:2,3').toJSON());
      expect(builder.svgCode).toBe(build('[color=red]>!ab!:2,3').svgCode);
    });

    it('marks the last letter where the character was the head', () => {
      const builder = build(wordOf({ isHeadGlyph: true, parts: [{ text: 'abc' }] }, { codeName: 'B313', parts: [{ codeName: 'B313' }] }));
      expect(builder.toString()).toBe('!abc!^/B313');
      expect(builder.toJSON()).toEqual(build('!abc!^/B313').toJSON());
    });

    it('writes letters as one text across a character that writes nothing', () => {
      const builder = build(wordOf({ parts: [{ text: 'a' }] }, { parts: [] }, { parts: [{ text: 'b' }] }));
      expect(builder.toString()).toBe('!ab!');
    });

    it.each([
      ['a code name', { codeName: 'B313', parts: [{ text: 'ab' }] }],
      ['a code', { glyphCode: 'B313', parts: [{ text: 'ab' }] }],
    ])('refuses the text of a character that holds %s of its own, which is no text written alone', (_label, character) => {
      const builder = build(wordOf(character));
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toEqual([{ code: 'WORD_AS_PART', source: '!ab!' }]);
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
    });

    it('reads a text with a letter that has no built-in shape as its letters too', () => {
      const builder = build(wordOf({ parts: [{ text: `K${LAMBDA}` }] }));
      expect(builder.toJSON().groups[0].glyphs).toEqual([{ parts: [{ text: 'K' }] }, { parts: [{ text: LAMBDA }] }]);
      expect(builder.toJSON()).toEqual(build(`!K${LAMBDA}!`).toJSON());
    });

    it('leaves one letter as the character it is', () => {
      const builder = build(wordOf({ options: { color: 'red' }, parts: [{ text: 'a', x: 2 }] }));
      expect(builder.toJSON()).toEqual(build('[color=red]!a!:2').toJSON());
    });

    it('refuses the text where a further part follows it, as a string does', () => {
      const builder = build(wordOf({ parts: [{ text: 'Karl' }, { codeName: 'B81' }] }));
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toEqual(reportsOf('!Karl!;B81'));
      expect(reportsOf('!Karl!;B81')).toEqual([{ code: 'WORD_AS_PART', source: '!Karl!' }]);
      expect(builder.toJSON()).toEqual(build('!Karl!;B81').toJSON());
      expect(builder.svgCode).toBe(build('!Karl!;B81').svgCode);
    });
  });

  describe('when a composition object holds a text in a later part', () => {
    it.each([
      ['H;!a!'],
      ['B313;!a!:3,0'],
      ['!a!;!b!:3,0'],
      ['H;[color=red]>!a!'],
      [`H;!${LAMBDA}!`],
    ])('reads the JSON of %s back as it was written', (input) => {
      const builder = build(build(input).toJSON());
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toEqual(reportsOf(input));
      expect([builder.toJSON(), builder.svgCode]).toEqual(shownBy(input));
      expect(builder.toString()).toBe(input);
    });

    it('reads one letter there as the part it is', () => {
      const builder = build(wordOf({ parts: [{ codeName: 'H' }, { text: 'a' }] }));
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].glyphs).toEqual([{ parts: [{ codeName: 'H' }, { text: 'a' }] }]);
      expect(builder.svgCode).toBe(build('H;!a!').svgCode);
    });

    it('refuses several letters there, as a string does', () => {
      const builder = build(wordOf({ parts: [{ codeName: 'H' }, { text: 'ab' }] }));
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toEqual([{ code: 'WORD_AS_PART', source: '!ab!' }]);
      expect(builder.toJSON()).toEqual(build('H;!ab!').toJSON());
      expect(builder.svgCode).toBe(build('H;!ab!').svgCode);
    });

    it('refuses several letters there whatever draws them', () => {
      const builder = build(wordOf({ parts: [{ codeName: 'H' }, { text: `${LAMBDA}${LAMBDA}` }] }));
      expect(builder.warnings.map(({ code }) => code)).toEqual(reportsOf(`H;!${LAMBDA}${LAMBDA}!`).map(({ code }) => code));
      expect(builder.warnings.map(({ code }) => code)).toContain('WORD_AS_PART');
    });
  });

  describe('when a composition object holds a text inside a part', () => {
    beforeAll(() => {
      BlissSVGBuilder.define({ TLSHELD: { type: 'glyph', codeString: 'H;!a!' } });
    });

    it('reads the deep JSON of a name that holds a letter back to the same picture', () => {
      const written = build('TLSHELD/B313');
      const builder = build(written.toJSON({ deep: true }));
      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toBe(written.svgCode);
      expect(builder.toString()).toBe('H;!a!/B313');
    });

    it('reads the default JSON of the name back to the same picture', () => {
      const written = build('TLSHELD/B313');
      const builder = build(written.toJSON());
      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toBe(written.svgCode);
    });

    it.each([
      ['with built-in shapes', 'ab'],
      ['whatever draws them', `${LAMBDA}${LAMBDA}`],
    ])('refuses several letters there, %s', (_label, text) => {
      const builder = build(wordOf({ parts: [{ codeName: 'B313', parts: [{ text }] }] }));
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toContainEqual({ code: 'WORD_AS_PART', source: `!${text}!` });
    });
  });
});
