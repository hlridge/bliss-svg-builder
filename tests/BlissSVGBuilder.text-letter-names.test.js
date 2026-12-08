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
 *   names and a link that places the letter, and for a run a font draws.
 *   The default save writes the text.
 * - A name for a run a font draws: one character where it leads one, moved
 *   with the position its name gives it, and a word in a later part, in a
 *   string and in a composition object.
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
  TLNFONTPLACED: { codeString: '!λμ!:2,0' },
  TLNWORDRED: { codeString: '!ab!', defaultOptions: { color: 'red' } },
  TLNUNDER: { codeString: 'H;!a!' },
  TLNOVER: { codeString: '!a!;C8' },
  TLNTWO: { codeString: '!a!;!b!:3,0' },
  TLNPLACED: { codeString: '!a!:2,0' },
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

    it('moves a run its name places, adding the position written on the name', () => {
      const moved = build('TLNFONTPLACED:2,0');

      expect(reportsOf(moved)).toEqual([['MISSING_LETTER_SHAPES', '!λμ!']]);
      expect(moved.toString()).toBe('!λμ!:4,0');
      expect(moved.svgCode).toBe(svgOf('!λμ!:4,0'));
    });

    it('draws a part of a composition object named for the run where it leads its character', () => {
      const led = build(objectOf({ codeName: 'TLNFONTRUN' }));

      expect(reportsOf(led)).toEqual([['MISSING_LETTER_SHAPES', '!λμ!']]);
      expect(led.svgCode).toBe(svgOf('TLNFONTRUN'));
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
      ['TLNFONTRUN', '!λμ!'],
    ])('writes %s as written, where the default save writes %s', (written, text) => {
      const builder = build(written);

      expect(builder.toString({ preserve: true })).toBe(written);
      expect(builder.toString()).toBe(text);
    });

    it.each([
      'TLNLETTER', 'TLNLETTER:2,0', 'TLNLETTER/!b!', 'TLNCHAIN', 'TLNMOVED', 'TLNMOVED:2,0', 'TLNRED', 'TLNFONTRUN',
      'TLNFONTPLACED', 'TLNFONTPLACED:2,0',
    ])('reloads the preserve object of %s to the same drawing', (written) => {
      const builder = build(written);

      expect(build(builder.toJSON({ preserve: true })).svgCode).toBe(builder.svgCode);
    });

    it('adds a position written on a name to the one its link gives the letter', () => {
      const moved = build('TLNMOVED:2,0');

      expect(moved.toString()).toBe('!a!:3,0');
      expect(svgOf(moved.toString({ preserve: true }))).toBe(moved.svgCode);
      expect(moved.toString({ preserve: true })).toContain('TLNMOVED');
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
