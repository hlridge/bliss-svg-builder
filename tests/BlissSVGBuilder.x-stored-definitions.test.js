import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that a definition's code string is stored in the text spelling: an X
 * run handed to `define()` or `patchDefinition()` is written as the inline
 * text that means the same before it is judged and stored, so a definition
 * written with X is the definition written with that text.
 *
 * Covers:
 * - What `getDefinition()` answers for a bare name, a typed glyph and a
 *   patched definition written with an X run: the text spelling, with the
 *   bracket before a run and the mark after it kept as an X run reads them.
 * - Every use of such a definition (alone, beside a letter and a Bliss
 *   character, under a part, a `;;` list, a position, a bracket and a head
 *   marker) drawing, saving and reporting as the same definition written in
 *   the text spelling does, and a few of them as the written string does.
 * - A typed definition judged by the text it writes: a glyph of a run of
 *   several letters refused as the word it is, also where the run has a
 *   hyphen or a letter with no built-in shape; a shape refused for its
 *   letters, by `define()` and `patchDefinition()` in the same words; a bare
 *   word whose run takes a position refused as any word with a coordinate
 *   inside it.
 * - A code string that holds no X run (`Xa5`, an X in an option value or a
 *   caption block, the internal key `XTXT_`): stored as written.
 * - The names an X run is written by staying refused as names.
 *
 * Does NOT cover:
 * - Which text an X string is written as, see `bliss-x-spelling.test.js`.
 * - An X run in a written string, see
 *   `BlissSVGBuilder.x-written-strings.test.js`; in a composition object, see
 *   `BlissSVGBuilder.x-object-input.test.js`.
 * - What a definition of a text is, see
 *   `BlissSVGBuilder.text-letter-definitions.test.js`.
 * - The letter characters `B29` to `B80`, `B118` and `B972`, whose own code
 *   strings are rewritten in the source.
 * - `define()`'s name guard on names with a hyphen and its anchors, see
 *   `BlissSVGBuilder.x-run-characters.test.js` and
 *   `BlissSVGBuilder.define-hardening.test.js`.
 *
 * The cases are it.each tables (the guide's sanctioned inline-table form),
 * one row a definition, which takes the file past the ~30-test soft cap.
 */

const NAME = 'SD_NAME';
const USES = [
  NAME, `${NAME}/Xb`, `Xb/${NAME}`, `B291/${NAME}`, `${NAME};B81`, `B291;${NAME}`,
  `${NAME};;B81`, `${NAME}:2,0`, `[color=red]${NAME}`, `${NAME}^/B291`,
];

const typed = (kind) => (kind === 'bare' ? {} : { type: kind });

// What define() answers for one definition, and the code string it keeps.
const stored = (kind, codeString) => {
  const { defined, errors } = BlissSVGBuilder.define({ [NAME]: { ...typed(kind), codeString } });
  const kept = BlissSVGBuilder.getDefinition(NAME)?.codeString;
  BlissSVGBuilder.removeDefinition(NAME);
  return { defined, errors, kept };
};

// What a builder draws, saves and reports.
const shown = (input) => {
  const builder = new BlissSVGBuilder(input);
  return {
    svg: builder.svgCode,
    string: builder.toString(),
    preserveString: builder.toString({ preserve: true }),
    json: builder.toJSON(),
    preserveJson: builder.toJSON({ preserve: true }),
    warnings: builder.warnings,
  };
};

// Every use of one definition, shown while the definition stands.
const usesOf = (kind, codeString, uses = USES) => {
  BlissSVGBuilder.define({ [NAME]: { ...typed(kind), codeString } });
  const all = uses.map(shown);
  BlissSVGBuilder.removeDefinition(NAME);
  return all;
};

const DEFINITIONS = [
  ['bare', 'XKarl', '!Karl!'],
  ['bare', 'Xa', '!a!'],
  ['bare', 'XAnna-Karin', '!Anna-Karin!'],
  ['bare', 'Xλμ', '!λμ!'],
  ['bare', 'Xa/Xλ', '!aλ!'],
  ['bare', 'B216/XOH', 'B216/!OH!'],
  ['bare', 'XK/[color=red]Xa/Xrl', '!K!/[color=red]!a!/!rl!'],
  ['bare', '[color=red]XKarl', '[color=red]!K!/!arl!'],
  ['bare', 'XKarl^', '!Karl!^'],
  ['bare', 'Xa{hi}', '!a!{hi}'],
  ['bare', ' X a ', '!a!'],
  ['glyph', 'Xa', '!a!'],
  ['glyph', 'Xλ', '!λ!'],
  ['glyph', 'Xa:2,0', '!a!:2,0'],
  ['glyph', '[color=red]>Xa', '[color=red]>!a!'],
  ['glyph', 'B291;Xa:2,8', 'B291;!a!:2,8'],
  ['glyph', 'Xa;Xb:3,0', '!a!;!b!:3,0'],
];

describe('BlissSVGBuilder x stored definitions', () => {
  describe('when define() is handed a code string that writes an X run', () => {
    it.each(DEFINITIONS)('stores a %s definition of "%s" as "%s"', (kind, written, spelled) => {
      expect(stored(kind, written)).toEqual({ defined: [NAME], errors: [], kept: spelled });
    });

    it.each(DEFINITIONS)('draws, saves and reports every use of a %s definition of "%s" as of one written "%s"', (kind, written, spelled) => {
      expect(usesOf(kind, written)).toEqual(usesOf(kind, spelled));
    });

    it.each([
      ['bare', 'XKarl', NAME, 'XKarl', '!Karl!'],
      ['bare', 'XAnna-Karin', NAME, 'XAnna-Karin', '!Anna-Karin!'],
      ['bare', 'B216/XOH', `${NAME}/Xb`, 'B216/XOH/Xb', 'B216/!OHb!'],
      ['glyph', 'Xa', `${NAME}/Xb`, 'Xa/Xb', '!ab!'],
      ['glyph', 'Xa:2,0', `Xb/${NAME}`, 'Xb/Xa:2,0', '!b!/!a!:2,0'],
      ['glyph', 'B291;Xa:2,8', NAME, 'B291;Xa:2,8', 'B291;!a!:2,8'],
    ])('draws a %s definition of "%s" used as %s as the string %s, saved %s', (kind, codeString, use, written, saved) => {
      const [used] = usesOf(kind, codeString, [use]);

      expect(used.warnings).toEqual([]);
      expect(used.svg).toBe(shown(written).svg);
      expect(used.string).toBe(saved);
    });

    it('reads a hyphenated run under a bare name as its letters, one character each', () => {
      BlissSVGBuilder.define({ [NAME]: { codeString: 'XAnna-Karin' } });
      const letters = new BlissSVGBuilder(NAME).groups[0].children.map((character) => character.char);
      BlissSVGBuilder.removeDefinition(NAME);

      expect(letters).toEqual([...'Anna-Karin']);
    });
  });

  describe('when define() is handed a typed definition whose X run is several letters', () => {
    it.each([
      ['Xab', '!ab!'],
      ['XAnna-Karin', '!Anna-Karin!'],
      ['Xaλ', '!aλ!'],
      ['B291;Xab', '!ab!'],
      ['Xab;C8', '!ab!'],
    ])('refuses a glyph of "%s" as the word it is, naming the text %s', (written, text) => {
      const { defined, errors } = stored('glyph', written);

      expect(defined).toEqual([]);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(`a glyph definition cannot be a multi-character word ("${text}" is one character for each of its letters)`);
    });

    it.each([
      ['Xa', '!a!'],
      ['Xab', '!ab!'],
      ['XAnna-Karin', '!Anna-Karin!'],
    ])('refuses a shape of "%s" for the letters it writes, naming the text %s', (written, text) => {
      const { defined, errors } = stored('shape', written);

      expect(defined).toEqual([]);
      expect(errors[0]).toContain(`cannot reference externalGlyph "${text}"`);
    });

    it('refuses a bare word whose run takes a position, as any word with a coordinate inside it', () => {
      const run = stored('bare', 'XKarl:2,3');

      expect(run.defined).toEqual([]);
      expect(run.errors[0]).toContain('cannot have internal coordinates');
      expect(run.errors).toEqual(stored('bare', '!Kar!/!l!:2,3').errors);
    });
  });

  describe('when a code string holds no X run', () => {
    it.each([
      'Xa5', 'X-', 'B291/MAXWELL', '[title=XKarl]B291', 'B291{XKarl}', 'XTXT_hi', '!XKarl!',
    ])('stores "%s" as written', (written) => {
      expect(stored('bare', written)).toEqual({ defined: [NAME], errors: [], kept: written });
    });
  });

  describe('when patchDefinition() is handed a code string that writes an X run', () => {
    it.each([
      ['bare', 'XKarl', '!Karl!'],
      ['bare', '[color=red]XKarl', '[color=red]!K!/!arl!'],
      ['glyph', 'Xa', '!a!'],
      ['glyph', 'B291;Xa:2,8', 'B291;!a!:2,8'],
    ])('stores a %s definition patched to "%s" as "%s", drawn as the string is', (kind, written, spelled) => {
      BlissSVGBuilder.define({ [NAME]: { ...typed(kind), codeString: 'B291' } });
      BlissSVGBuilder.patchDefinition(NAME, { codeString: written });
      const kept = BlissSVGBuilder.getDefinition(NAME).codeString;
      const drawn = shown(NAME).svg;
      BlissSVGBuilder.removeDefinition(NAME);

      expect(kept).toBe(spelled);
      expect(drawn).toBe(shown(written).svg);
    });

    it.each(['Xab', 'XAnna-Karin'])('refuses to make a typed glyph the run "%s", naming its text, and leaves it as it was', (written) => {
      BlissSVGBuilder.define({ [NAME]: { type: 'glyph', codeString: 'B291' } });
      const patch = () => BlissSVGBuilder.patchDefinition(NAME, { codeString: written });
      const text = `!${written.slice(1)}!`;

      expect(patch).toThrow(`a glyph definition cannot be a multi-character word ("${text}" is one character for each of its letters)`);
      expect(BlissSVGBuilder.getDefinition(NAME).codeString).toBe('B291');
      BlissSVGBuilder.removeDefinition(NAME);
    });

    it.each(['Xa', 'Xab', 'Xaλ', 'XAnna-Karin'])('refuses to make a shape the run "%s" for the letters it writes, as define() refuses it', (written) => {
      BlissSVGBuilder.define({ [NAME]: { type: 'shape', codeString: 'HL8' } });
      const patch = () => BlissSVGBuilder.patchDefinition(NAME, { codeString: written });

      expect(patch).toThrow(`cannot reference externalGlyph "!${written.slice(1)}!"`);
      expect(BlissSVGBuilder.getDefinition(NAME).codeString).toBe('HL8');
      BlissSVGBuilder.removeDefinition(NAME);
    });

    it('refuses to make a typed glyph a word that names a bare alias as the word it is, before its references are judged', () => {
      // pins that only a shape has its references judged first: define() says the same of this glyph
      const definitions = { SD_WORD: { codeString: 'B313/B291' }, [NAME]: { type: 'glyph', codeString: 'B291' } };
      BlissSVGBuilder.define(definitions);
      const patch = () => BlissSVGBuilder.patchDefinition(NAME, { codeString: 'SD_WORD/Xa' });
      const defined = BlissSVGBuilder.define({ SD_OTHER: { type: 'glyph', codeString: 'SD_WORD/Xa' } });

      expect(patch).toThrow('a glyph definition cannot be a multi-character word (its codeString contains "/")');
      expect(defined.errors[0]).toContain('a glyph definition cannot be a multi-character word (its codeString contains "/")');
      Object.keys(definitions).forEach((name) => BlissSVGBuilder.removeDefinition(name));
    });
  });

  describe('when define() names a code as an X run is written', () => {
    it.each(['Xa', 'XKarl', 'XAnna-Karin', 'Xλ'])('refuses the name %s, which written is read as a text', (name) => {
      const { defined, errors } = BlissSVGBuilder.define({ [name]: { codeString: 'B291' } });

      expect(defined).toEqual([]);
      expect(errors[0]).toContain('external-character namespace');
    });

    it.each(['Xa5', 'XRAY1', 'XTXT_hi'])('accepts the name %s, which no X run is written by', (name) => {
      const { defined, errors } = BlissSVGBuilder.define({ [name]: { codeString: 'B291' } });
      BlissSVGBuilder.removeDefinition(name);

      expect(errors).toEqual([]);
      expect(defined).toEqual([name]);
    });
  });
});
