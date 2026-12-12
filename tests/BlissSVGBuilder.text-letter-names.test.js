import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that a bare name for a character made with a text letter is read as a
 * bare name for any one character is: its own options style the part it
 * draws, a position written on it moves the whole character, and a preserve
 * save writes the name back.
 *
 * Covers:
 * - A position on a name whose code string composes a letter with another
 *   part, or places its letter: every part moves, and the position adds to
 *   the one the name gives.
 * - A preserve save writing the name of one letter where it stood: alone,
 *   moved, in a word, under a bracket and a `;;` list, through a chain of
 *   names and a link that places the letter. The default save writes the
 *   text.
 * - A name whose own code string places its letter (`!a!:2,0`): kept by a
 *   preserve save alone, through a further name and as a later part, where
 *   the part handle reports the letter's place and no name.
 * - A bare name for a typed glyph of one letter: the preserve save writes
 *   the name written, not the glyph's, in the string and in the object,
 *   through a chain, in a word and for a letter a font draws; an object
 *   whose letter is no longer the name's is spelled out.
 * - A name for a run a font draws: a word of its letters, as a name for
 *   built-in letters is. It takes no place inside its definition, is a word
 *   wherever a part stands, in a string and in a composition object, and is
 *   written as its text by a preserve save.
 * - The name's own options (a bracket leading its code string, its
 *   `defaultOptions`) styling the letter and nothing beside it: an indicator
 *   added to the word and a bracket written on the name keep their own.
 *
 * Does NOT cover:
 * - What a definition of a text is (a word, one letter, a typed glyph), see
 *   `BlissSVGBuilder.text-letter-definitions.test.js`.
 * - A name written where a part stands (`H;NAME`), see the same file.
 * - A name for a Bliss character under a position, a bracket and a preserve
 *   save, see `BlissSVGBuilder.alias-chain-names.test.js` and
 *   `BlissSVGBuilder.alias-name-preserve.test.js`.
 */

const DEFINITIONS = {
  TLNLETTER: { codeString: '!a!' },
  TLNCHAIN: { codeString: 'TLNLETTER' },
  TLNMOVED: { codeString: 'TLNLETTER:1,0' },
  TLNRED: { codeString: '[color=red]!a!' },
  TLNDEFAULTRED: { codeString: '!a!', defaultOptions: { color: 'red' } },
  TLNFONTRED: { codeString: '[color=red]!λ!' },
  TLNFONTRUN: { codeString: '!λμ!' },
  TLNWORDRED: { codeString: '!ab!', defaultOptions: { color: 'red' } },
  TLNUNDER: { codeString: 'H;!a!' },
  TLNOVER: { codeString: '!a!;C8' },
  TLNTWO: { codeString: '!a!;!b!:3,0' },
  TLNPLACED: { codeString: '!a!:2,0' },
  TLNPLACEDBLUE: { codeString: 'TLNPLACED', defaultOptions: { color: 'blue' } },
  TLNPLACEDMOVED: { codeString: 'TLNPLACED:1,0' },
  TLNPLACEDACROSS: { codeString: '!a!:2,' },
  TLNPLACEDDOWN: { codeString: '!a!:,3' },
  TLNGLYPH: { type: 'glyph', codeString: '!a!' },
  TLNGLYPHNAME: { codeString: 'TLNGLYPH' },
  TLNGLYPHRED: { codeString: 'TLNGLYPH', defaultOptions: { color: 'red' } },
  TLNGLYPHCHAIN: { codeString: 'TLNGLYPHNAME' },
  TLNFONTGLYPH: { type: 'glyph', codeString: '!λ!' },
  TLNFONTGLYPHNAME: { codeString: 'TLNFONTGLYPH' },
};

const build = (input) => new BlissSVGBuilder(input);
const svgOf = (input) => build(input).svgCode;
const preserved = (input) => build(input).toString({ preserve: true });

describe('BlissSVGBuilder text letter names', () => {
  beforeAll(() => {
    expect(BlissSVGBuilder.define(DEFINITIONS).errors).toEqual([]);
  });

  afterAll(() => {
    for (const code of Object.keys(DEFINITIONS)) BlissSVGBuilder.removeDefinition(code);
  });

  describe('when a position is written on a name that composes or places its letter', () => {
    it.each([
      ['TLNUNDER', 'H:2,0;!a!:2,0'],
      ['TLNOVER', '!a!:2,0;C8:2,0'],
      ['TLNTWO', '!a!:2,0;!b!:5,0'],
      ['TLNPLACED', '!a!:4,0'],
    ])('moves every part of %s, saved %s', (name, saved) => {
      const moved = build(`${name}:2,0`);

      expect(moved.warnings).toEqual([]);
      expect(moved.toString()).toBe(saved);
      expect(moved.svgCode).toBe(svgOf(saved));
    });

    it.each(['TLNUNDER', 'TLNOVER', 'TLNTWO', 'TLNPLACED'])('writes %s back with its position in a preserve save that draws the same', (name) => {
      const save = preserved(`${name}:2,0`);

      expect(save).toMatch(new RegExp(`^${name}:2`));
      expect(svgOf(save)).toBe(svgOf(`${name}:2,0`));
    });
  });

  describe('when a name stands for a run a font draws', () => {
    const objectOf = (...parts) => ({ groups: [{ glyphs: [{ parts }] }] });
    const reportsOf = (builder) => builder.warnings.map((warning) => [warning.code, warning.source]);

    // note: such a run is a word of its letters, and a word's definition
    // holds no place of its own; it was one character, which a name could place
    it('refuses a name that places the run, as a name that places any word of letters', () => {
      const errorsOf = (codeString) => BlissSVGBuilder.define({ TLNFONTPLACED: { codeString } }).errors;

      expect(errorsOf('!λμ!:2,0')).toEqual(errorsOf('!ab!:2,0').map((error) => error.replace('!ab!', '!λμ!')));
      expect(errorsOf('!λμ!:2,0')).toHaveLength(1);
      expect(errorsOf('!λμ!:2,0')[0]).toContain('word definitions ("!λμ!" is one character for each of its letters) cannot have internal coordinates');
      expect(build('TLNFONTPLACED').warnings.map((warning) => warning.code)).toEqual(['UNKNOWN_CODE']);
    });

    it('refuses a part of a composition object named for the run where it leads its character too: the name is a word', () => {
      const led = build(objectOf({ codeName: 'TLNFONTRUN' }));

      expect(reportsOf(led)).toEqual([['WORD_AS_PART', 'TLNFONTRUN']]);
      expect(led.svgCode).not.toContain('<path');
    });

    it('writes the text of the run in a preserve save, as for any name of a word, and draws it as the text', () => {
      expect(preserved('TLNFONTRUN')).toBe('!λμ!');
      expect(build('TLNFONTRUN').toString()).toBe('!λμ!');
      expect(svgOf('TLNFONTRUN')).toBe(svgOf('!λμ!'));
    });

    it('refuses a later part of a composition object named for the run, as the string does: several letters are a word there', () => {
      const later = build(objectOf({ codeName: 'H' }, { codeName: 'TLNFONTRUN' }));

      expect(reportsOf(later)).toEqual(reportsOf(build('H;TLNFONTRUN')));
      expect(reportsOf(later).map(([code]) => code)).toEqual(['WORD_AS_PART']);
    });
  });

  describe('when a preserve save writes a bare name for one letter', () => {
    it.each([
      ['TLNLETTER', '!a!'],
      ['TLNLETTER:2,0', '!a!:2,0'],
      ['TLNLETTER/!b!', '!ab!'],
      ['B291/TLNLETTER', 'B291/!a!'],
      ['TLNLETTER;;B81', '!a!;;B81'],
      ['[color=blue]TLNLETTER', '[color=blue]!a!'],
      ['TLNCHAIN', '!a!'],
      ['TLNMOVED', '!a!:1,0'],
      ['TLNRED', '[color=red]>!a!'],
      ['TLNDEFAULTRED', '[color=red]>!a!'],
      ['TLNFONTRED', '[color=red]>!λ!'],
      ['TLNPLACED', '!a!:2,0'],
      ['TLNPLACEDBLUE', '[color=blue]>!a!:2,0'],
      ['TLNPLACEDMOVED', '!a!:3,0'],
      ['TLNPLACEDMOVED:1,1', '!a!:4,1'],
      ['B313;TLNPLACEDBLUE', 'B313;[color=blue]>!a!:2,0'],
      ['TLNPLACED/!b!', '!a!:2,0/!b!'],
    ])('writes %s as written, where the default save writes %s', (written, text) => {
      const builder = build(written);

      expect(builder.toString({ preserve: true })).toBe(written);
      expect(builder.toString()).toBe(text);
    });

    it.each([
      'TLNLETTER', 'TLNLETTER:2,0', 'TLNLETTER/!b!', 'TLNCHAIN', 'TLNMOVED', 'TLNMOVED:2,0', 'TLNRED', 'TLNFONTRUN',
      'TLNPLACED', 'TLNPLACEDBLUE', 'TLNPLACEDMOVED:1,1', 'B313;TLNPLACEDBLUE',
    ])('reloads the preserve object of %s to the same drawing', (written) => {
      const builder = build(written);

      expect(build(builder.toJSON({ preserve: true })).svgCode).toBe(builder.svgCode);
    });

    it.each([
      ['TLNPLACED', '!a!:2,0'],
      ['TLNPLACEDBLUE', '[color=blue]>!a!:2,0'],
      ['TLNPLACEDMOVED', '!a!:3,0'],
      ['B313;TLNPLACEDBLUE', 'B313;[color=blue]>!a!:2,0'],
      ['B313;TLNPLACEDMOVED:1,1', 'B313;!a!:4,1'],
      // pins that an axis the name leaves empty is no position: read as written it was refused
      ['B313;TLNPLACEDACROSS', 'B313;!a!:2'],
      ['B313;TLNPLACEDDOWN', 'B313;!a!:,3'],
      ['TLNPLACEDACROSS:1,1', '!a!:3,1'],
      ['TLNPLACEDDOWN:1,1', '!a!:1,4'],
    ])('draws %s, whose name places its letter, as %s', (written, text) => {
      const builder = build(written);

      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toBe(svgOf(text));
      expect(build(builder.toString({ preserve: true })).svgCode).toBe(builder.svgCode);
    });

    it('reports the letter of a name that places it as the part it is: no name, at its place', () => {
      const part = build('B313;TLNPLACEDBLUE').glyph(0).part(1);
      const written = build('B313;[color=blue]>!a!:2,0').glyph(0).part(1);

      expect([part.codeName, part.x, part.y]).toEqual(['', 2, 0]);
      expect([part.codeName, part.x, part.y]).toEqual([written.codeName, written.x, written.y]);
    });

    it('adds a position written on a name to the one its link gives the letter', () => {
      const moved = build('TLNMOVED:2,0');

      expect(moved.toString()).toBe('!a!:3,0');
      expect(svgOf(moved.toString({ preserve: true }))).toBe(moved.svgCode);
      expect(moved.toString({ preserve: true })).toContain('TLNMOVED');
    });
  });

  describe('when a bare name stands for a typed glyph of one letter', () => {
    it.each([
      ['TLNGLYPHNAME', '!a!'],
      ['TLNGLYPHRED', '[color=red]>!a!'],
      ['TLNGLYPHCHAIN', '!a!'],
      ['TLNGLYPHNAME/!b!', '!ab!'],
      ['B291/TLNGLYPHNAME', 'B291/!a!'],
      ['TLNGLYPHNAME;;B81', '!a!;;B81'],
      ['[color=blue]TLNGLYPHNAME', '[color=blue]!a!'],
      ['TLNGLYPHNAME:2,0', '!a!:2,0'],
      ['B291;TLNGLYPHNAME', 'B291;!a!'],
      ['TLNFONTGLYPHNAME', '!λ!'],
    ])('writes %s as written under preserve, where the default save writes %s', (written, text) => {
      const builder = build(written);

      expect(builder.toString({ preserve: true })).toBe(written);
      expect(builder.toString()).toBe(text);
      expect(svgOf(written)).toBe(svgOf(text));
    });

    it.each([
      ['TLNGLYPHNAME', 'TLNGLYPH', 'a'],
      ['TLNGLYPHCHAIN', 'TLNGLYPH', 'a'],
      ['TLNFONTGLYPHNAME', 'TLNFONTGLYPH', 'λ'],
    ])('names the character %s and its part %s in the preserve object', (written, glyphName, letter) => {
      const builder = build(written);
      const [character] = builder.toJSON({ preserve: true }).groups[0].glyphs;

      expect(character).toEqual({ codeName: written, parts: [{ codeName: glyphName, text: letter }] });
      expect(build(builder.toJSON({ preserve: true })).svgCode).toBe(builder.svgCode);
    });

    it('keeps the name beside the colour its own defaultOptions give the letter', () => {
      const [character] = build('TLNGLYPHRED').toJSON({ preserve: true }).groups[0].glyphs;

      expect(character).toEqual({
        codeName: 'TLNGLYPHRED',
        parts: [{ codeName: 'TLNGLYPH', options: { color: 'red' }, text: 'a' }],
      });
    });

    it('spells out a character that carries the name over another letter', () => {
      // pins that the letters are compared: a name kept here would reload as its own letter
      const other = build({ groups: [{ glyphs: [{ codeName: 'TLNGLYPHNAME', parts: [{ text: 'b' }] }] }] });

      expect(other.toString({ preserve: true })).toBe('!b!');
      expect(other.svgCode).toBe(svgOf('!b!'));
    });

    it.each([
      ['glyphCode', 'a', 'TLNGLYPH', '!a!'],
      ['codeName', 'a', 'TLNGLYPH', '!a!'],
      ['glyphCode', 'b', '!b!', '!b!'],
      ['codeName', 'b', '!b!', '!b!'],
    ])('reads an object naming the glyph by %s over the letter %s as %s, drawn as %s', (field, letter, kept, drawn) => {
      // pins that the object's letter is drawn: the glyph's own once took the place of any letter
      const builder = build({ groups: [{ glyphs: [{ [field]: 'TLNGLYPH', parts: [{ text: letter }] }] }] });

      expect(builder.toString({ preserve: true })).toBe(kept);
      expect(builder.svgCode).toBe(svgOf(drawn));
    });
  });

  describe('when a bare name gives its letter options', () => {
    it.each(['TLNRED', 'TLNDEFAULTRED'])('styles the letter of %s as a part bracket on it does', (name) => {
      expect(build(name).warnings).toEqual([]);
      expect(svgOf(name)).toBe(svgOf('[color=red]>!a!'));
    });

    it('leaves an indicator added to the word in its own colour', () => {
      // note: a definition's own options are its part's, never its character's
      expect(build('TLNRED;;B81').toString()).toBe('[color=red]>!a!;;B81');
      expect(svgOf('TLNRED;;B81')).toBe(svgOf('[color=red]>!a!;;B81'));
      expect(svgOf('TLNRED;;B81')).not.toBe(svgOf('[color=red]!a!;;B81'));
    });

    it('keeps its own colour on the letter under a character bracket written on the name', () => {
      expect(build('[color=blue]TLNRED').toString()).toBe('[color=blue][color=red]>!a!');
      expect(svgOf('[color=blue]TLNRED')).toBe(svgOf('[color=blue][color=red]>!a!'));
    });

    it('styles every letter of a named word by its defaultOptions, as a part bracket before the text does', () => {
      expect(build('TLNWORDRED').warnings).toEqual([]);
      expect(svgOf('TLNWORDRED')).toBe(svgOf('[color=red]>!ab!'));
      expect(build('TLNWORDRED').toString()).toBe(build('[color=red]>!ab!').toString());
    });

    it('styles a letter a font draws as a part bracket on it does', () => {
      expect(svgOf('TLNFONTRED')).toBe(svgOf('[color=red]>!λ!'));
    });
  });
});
