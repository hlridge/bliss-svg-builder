import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins what a definition is when its code string writes an inline text: a
 * word where the text is several letters, one character where it is one
 * letter, under a bare name and in a typed glyph.
 *
 * Covers:
 * - A bare name for a text of several letters is read as any name of a word
 *   is: a head marker, a character bracket, a `;` part and a part slot are
 *   reported on the name, and a position goes on its first character.
 *   A name for a run a font draws is its letters in the same way.
 * - A bare name for one letter is that letter: alone, with a position, as a
 *   part, through a chain of names, and where the letter is a `/`.
 * - A typed glyph of one letter reports the letter under its own name, stands
 *   and kerns as the same glyph of an X letter, and is saved by name in a
 *   preserve save.
 *   Where its code string places or styles the letter it is still that
 *   letter beside another: a letter gap apart, every save reloading.
 * - A typed glyph of one letter with a kerning table of its own kerns by
 *   that table and not the letter's: in a string, under a bare name, with a
 *   part, put in by the API, and read back from a preserve save.
 * - `define()` and `patchDefinition()` refuse a typed definition whose text
 *   is several letters, whatever draws them, naming the text; a shape that
 *   writes a letter is refused as one that names an X letter.
 *
 * Does NOT cover:
 * - A text written in the input itself, see
 *   `BlissSVGBuilder.text-letters.test.js`.
 * - Where a text opens and closes inside a code string, and a position on a
 *   text inside a named word, see
 *   `BlissSVGBuilder.definition-regions.test.js`.
 * - How the parser reads a name for a text, see
 *   `BlissParser.inline-text.test.js`.
 */

const DEFINITIONS = {
  TLDNAME: { codeString: '!Karl!' },
  TLDWORD: { codeString: 'B313/B291' },
  TLDLETTER: { codeString: '!a!' },
  TLDCHAIN: { codeString: 'TLDLETTER' },
  TLDSLASH: { codeString: '!/!' },
  TLDFONTRUN: { codeString: '!λμ!' },
  TLDGLYPH: { type: 'glyph', codeString: '!a!' },
  TLDXGLYPH: { type: 'glyph', codeString: 'Xa' },
  TLDPARTGLYPH: { type: 'glyph', codeString: 'H;!a!' },
  TLDPLACEDGLYPH: { type: 'glyph', codeString: '!a!:2,0' },
  TLDREDGLYPH: { type: 'glyph', codeString: '[color=red]>!a!' },
  TLDPLACEDCAP: { type: 'glyph', codeString: '!A!:2,0' },
  TLDKERNED: { type: 'glyph', codeString: '!A!', kerningRules: { V: -2 } },
  TLDKERNEDNAME: { codeString: 'TLDKERNED' },
};

const build = (input) => new BlissSVGBuilder(input);
const svgOf = (input) => build(input).svgCode;
const reportsOf = (input) => build(input).warnings.map((warning) => [warning.code, warning.source]);
const charactersOf = (input) => build(input).groups[0].children;
const errorOf = (name, definition) => BlissSVGBuilder.define({ [name]: definition }, { overwrite: true }).errors.join(' | ');
const wordOfLetters = (text) => `cannot be a multi-character word ("${text}" is one character for each of its letters)`;

describe('BlissSVGBuilder text letter definitions', () => {
  beforeAll(() => {
    expect(BlissSVGBuilder.define(DEFINITIONS).errors).toEqual([]);
  });

  afterAll(() => {
    for (const code of [...Object.keys(DEFINITIONS), 'TLDREFUSED', 'TLDPATCHED']) BlissSVGBuilder.removeDefinition(code);
  });

  describe('when a bare name stands for a text of several letters', () => {
    it('is the letters of the text, one character each, drawn as the text is', () => {
      expect(charactersOf('TLDNAME').map((character) => [character.char, character.isText])).toEqual([
        ['K', true], ['a', true], ['r', true], ['l', true],
      ]);
      expect(reportsOf('TLDNAME')).toEqual([]);
      expect(svgOf('TLDNAME')).toBe(svgOf('!Karl!'));
    });

    it.each([
      ['a head marker', (name) => `${name}^`, 'MISPLACED_HEAD_MARKER'],
      ['a character bracket', (name) => `[color=red]${name}`, 'MISPLACED_CHARACTER_OPTION'],
      ['a part after it', (name) => `${name};B81`, 'MISPLACED_CHARACTER_INDICATOR'],
    ])('reports %s on the name and draws the word without it, as on a name for two characters', (_, write, code) => {
      expect(reportsOf(write('TLDNAME'))).toEqual([[code, 'TLDNAME']]);
      expect(reportsOf(write('TLDWORD'))).toEqual([[code, 'TLDWORD']]);
      expect(svgOf(write('TLDNAME'))).toBe(svgOf('TLDNAME'));
      expect(svgOf(write('TLDWORD'))).toBe(svgOf('TLDWORD'));
    });

    it('refuses the name in a part and draws nothing of the character, as a name for two characters', () => {
      expect(reportsOf('H;TLDNAME')).toEqual([['WORD_AS_PART', 'TLDNAME']]);
      expect(reportsOf('H;TLDWORD')).toEqual([['WORD_AS_PART', 'TLDWORD']]);
      expect(svgOf('H;TLDNAME')).not.toContain('<path');
    });

    it('puts a position on its first letter alone, as on the first character of any named word', () => {
      const letters = build('TLDNAME:2,3');
      const characters = build('TLDWORD:2,3');

      expect(letters.warnings).toEqual([]);
      expect(letters.toJSON().groups[0].glyphs.map((glyph) => glyph.parts[0])).toEqual([
        { text: 'K', x: 2, y: 3 }, { text: 'a' }, { text: 'r' }, { text: 'l' },
      ]);
      expect(characters.toJSON().groups[0].glyphs.map((glyph) => glyph.parts[0])).toEqual([
        { codeName: 'B313', x: 2, y: 3 }, { codeName: 'B291' },
      ]);
    });

    it('is the letters of a run a font draws too, one character each under a bare name', () => {
      // pins the split between a bare name and a typed glyph in define()'s
      // word check: the bare name is taken, and stands for the word
      expect(charactersOf('TLDFONTRUN').map((character) => [character.char, character.isText])).toEqual([['λ', true], ['μ', true]]);
      expect(svgOf('TLDFONTRUN')).toBe(svgOf('!λμ!'));
    });

    // regression: a position on the name refused the run as a word in a part,
    // once the code string a name stands for was judged a second time and its
    // text no longer found (2026-12-08)
    it('puts a position on the first letter of a named run a font draws, which moves the run along the line', () => {
      expect(reportsOf('TLDFONTRUN:2,0')).toEqual([['MISSING_LETTER_SHAPES', '!λμ!']]);
      expect(svgOf('TLDFONTRUN:2,0')).toBe(svgOf('!λμ!:2,0'));
      expect(build('TLDFONTRUN:2,0').toString()).toBe('!λ!:2,0/!μ!');
    });

    it('refuses a name for a run a font draws in a part, by the name, as a name for built-in letters', () => {
      expect(reportsOf('H;TLDFONTRUN')).toEqual([['WORD_AS_PART', 'TLDFONTRUN']]);
      expect(svgOf('H;TLDFONTRUN')).not.toContain('<path');
    });
  });

  describe('when a bare name stands for one letter', () => {
    it('is that letter, alone and with a position', () => {
      expect(charactersOf('TLDLETTER').map((character) => [character.char, character.isText])).toEqual([['a', true]]);
      expect(svgOf('TLDLETTER')).toBe(svgOf('!a!'));
      expect(svgOf('TLDLETTER:2,3')).toBe(svgOf('!a!:2,3'));
      expect(reportsOf('TLDLETTER:2,3')).toEqual([]);
    });

    it.each(['TLDLETTER', 'TLDCHAIN'])('is a part of a character as %s', (name) => {
      expect(reportsOf(`H;${name}`)).toEqual([]);
      expect(svgOf(`H;${name}`)).toBe(svgOf('H;!a!'));
      expect(build(`H;${name}`).toString()).toBe('H;!a!');
    });

    it('writes the name back where it stood as a part, in a preserve save', () => {
      expect(build('H;TLDLETTER').toString({ preserve: true })).toBe('H;TLDLETTER');
      expect(build('H;TLDCHAIN').toString({ preserve: true })).toBe('H;TLDCHAIN');
    });

    it('reads a "/" between the marks as the one letter it is, not as a break between characters', () => {
      expect(charactersOf('TLDSLASH').map((character) => character.char)).toEqual(['/']);
      expect(reportsOf('H;TLDSLASH')).toEqual([]);
      expect(svgOf('H;TLDSLASH')).toBe(svgOf('H;!/!'));
    });
  });

  describe('when a composition object names a text', () => {
    const objectOf = (...glyphs) => ({ groups: [{ glyphs }] });

    it.each([
      ['TLDLETTER', 'H;!a!'],
      ['TLDCHAIN', 'H;!a!'],
      ['TLDSLASH', 'H;!/!'],
    ])('draws a part named %s as the letter it is', (name, written) => {
      const builder = build(objectOf({ parts: [{ codeName: 'H' }, { codeName: name }] }));

      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toBe(svgOf(written));
    });

    it('refuses a part named for a text of several letters, quoting the name', () => {
      const builder = build(objectOf({ parts: [{ codeName: 'H' }, { codeName: 'TLDNAME' }] }));

      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['WORD_AS_PART', 'TLDNAME']]);
    });

    it('builds a typed glyph of a letter named twice as the string does: the letter, a letter gap apart', () => {
      const named = { codeName: 'TLDGLYPH', parts: [{ codeName: 'TLDGLYPH' }] };
      const builder = build(objectOf(named, named));

      expect(builder.warnings).toEqual([]);
      expect(builder.groups[0].children.map((character) => character.char)).toEqual(['a', 'a']);
      expect(builder.svgCode).toBe(svgOf('TLDGLYPH/TLDGLYPH'));
    });
  });

  describe('when a typed glyph is one letter', () => {
    it('reports the letter under its own name and draws the letter', () => {
      const [character] = charactersOf('TLDGLYPH');

      expect([character.codeName, character.char, character.isText, character.isExternalGlyph])
        .toEqual(['TLDGLYPH', 'a', true, true]);
      expect(reportsOf('TLDGLYPH')).toEqual([]);
      expect(svgOf('TLDGLYPH')).toBe(svgOf('!a!'));
    });

    it('stands a letter gap from itself, as the same glyph of an X letter does', () => {
      const [, second] = charactersOf('TLDGLYPH/TLDGLYPH');

      expect(second.x).toBe(charactersOf('TLDXGLYPH/TLDXGLYPH')[1].x);
      expect(second.x).toBeCloseTo(3.1994, 4);
    });

    it.each([
      ['with a position', 'TLDGLYPH:2,3', '!a!:2,3'],
      ['with a part after it', 'TLDGLYPH;B81', '!a!;B81'],
      ['as a part', 'H;TLDGLYPH', 'H;!a!'],
    ])('draws %s what the letter draws there', (_, input, written) => {
      expect(reportsOf(input)).toEqual([]);
      expect(svgOf(input)).toBe(svgOf(written));
    });

    // regression: a glyph whose code string places or styles its letter
    // reported no letter, so it stood a character gap from the next letter
    // and its saves reloaded to another drawing (2026-12-08)
    it.each([
      ['places the letter, before a letter', 'TLDPLACEDGLYPH/!b!', '!a!:2,0/!b!'],
      ['places the letter, after a letter', '!b!/TLDPLACEDGLYPH', '!b!/!a!:2,0'],
      ['styles the letter, before a letter', 'TLDREDGLYPH/!b!', '[color=red]>!a!/!b!'],
      ['styles the letter, after a letter', '!b!/TLDREDGLYPH', '!b!/[color=red]>!a!'],
      // pins the letter's kerning table on the name: without it A and V stand unkerned
      ['places a letter that kerns with the next', 'TLDPLACEDCAP/!V!', '!A!:2,0/!V!'],
    ])('is the letter where its code string %s: drawn and saved as the letter written so', (_, input, written) => {
      const builder = build(input);

      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toBe(svgOf(written));
      expect(builder.toString()).toBe(written);
      expect(svgOf(builder.toJSON())).toBe(builder.svgCode);
      expect(svgOf(builder.toJSON({ preserve: true }))).toBe(builder.svgCode);
    });

    it('reports the letter it places, as the glyph of the letter alone does', () => {
      const [character] = charactersOf('TLDPLACEDGLYPH');

      expect([character.codeName, character.char, character.isExternalGlyph]).toEqual(['TLDPLACEDGLYPH', 'a', true]);
    });

    it('is saved by name in a preserve save and as the letter in the default one', () => {
      expect(build('TLDGLYPH').toString()).toBe('!a!');
      expect(build('TLDGLYPH').toString({ preserve: true })).toBe('TLDGLYPH');
      expect(svgOf(build('TLDGLYPH/TLDGLYPH').toString({ preserve: true }))).toBe(svgOf('TLDGLYPH/TLDGLYPH'));
    });

    it('writes the text and no code name to JSON', () => {
      const json = build('TLDGLYPH').toJSON();

      expect(json.groups[0].glyphs).toEqual([{ parts: [{ text: 'a' }] }]);
      expect(JSON.stringify(json)).not.toContain('﷐');
    });

    it('draws a typed glyph that holds a letter as a later part, and saves it by name', () => {
      const builder = build('TLDPARTGLYPH');

      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toBe(svgOf('H;!a!'));
      expect(builder.groups[0].children[0].codeName).toBe('TLDPARTGLYPH');
      expect(builder.toString()).toBe('H;!a!');
      expect(builder.toString({ preserve: true })).toBe('TLDPARTGLYPH');
    });
  });

  describe('when a typed glyph of one letter sets a kerning table of its own', () => {
    // The letter gap with nothing set, and the room the glyph's own rule for
    // V adds to it (a rule is how much nearer the next letter stands).
    const OWN_GAP = 272 / 356 + 2;
    const firstGap = (builder) => {
      const [first, second] = builder.groups[0].children;
      return second.x - (first.x + first.width);
    };
    const edited = (input, edit) => {
      const builder = build(input);
      edit(builder);
      return builder;
    };

    it.each([
      ['written before the letter', () => build('TLDKERNED/!V!')],
      ['written by a bare name for it', () => build('TLDKERNEDNAME/!V!')],
      ['holding a part', () => build('TLDKERNED;B86/!V!')],
      ['put first by replacePart()', () => edited('B313/!V!', (builder) => builder.glyph(0).replacePart(0, 'TLDKERNED'))],
      ['put in by insertGlyph()', () => edited('!V!', (builder) => builder.group(0).insertGlyph(0, 'TLDKERNED'))],
      ['read from its preserve string', () => build(build('TLDKERNED/!V!').toString({ preserve: true }))],
      ['read from its preserve object', () => build(build('TLDKERNED/!V!').toJSON({ preserve: true }))],
    ])('kerns by its own table and not by that of the letter, %s', (_, made) => {
      // regression: the letter's own table replaced the one the glyph sets,
      // so the glyph stood as the bare letter does
      expect(firstGap(made())).toBeCloseTo(OWN_GAP, 10);
      expect(firstGap(build('!AV!'))).toBeLessThan(272 / 356);
    });

    it('sets the rules of the letter aside whole: a letter its table does not name stands the plain gap away', () => {
      expect(firstGap(build('TLDKERNED/!T!'))).toBeCloseTo(272 / 356, 10);
      expect(firstGap(build('!AT!'))).toBeLessThan(272 / 356);
    });

    // regression guard, red until the save writes the gap: the default save
    // spells the glyph out as its letter, and the letter's own table then
    // kerns the pair on reload. Backlog: "The default save of a typed glyph
    // with kerningRules of its own reloads without them".
    it('reloads its default save to the same picture', () => {
      const builder = build('TLDKERNED/!V!');
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON()).svgCode).toBe(builder.svgCode);
    });
  });

  describe('when define() is handed a typed definition that writes a text', () => {
    it('defines a typed glyph of one letter with a caption block written after it', () => {
      const result = BlissSVGBuilder.define({ TLDCAPTIONED: { type: 'glyph', codeString: '!a!{hello}' } }, { overwrite: true });

      expect(result).toMatchObject({ defined: ['TLDCAPTIONED'], errors: [] });
      expect(BlissSVGBuilder.getDefinition('TLDCAPTIONED').codeString).toBe('!a!{hello}');
    });

    it.each([
      ['!Karl!', '!Karl!'],
      ['H;!ab!', '!ab!'],
      // letters no built-in shape draws are letters all the same: such a glyph could never be drawn
      ['!λμ!', '!λμ!'],
      ['!Kλ!', '!Kλ!'],
      ['H;!λμ!', '!λμ!'],
    ])('refuses a glyph of %s, naming the text of several letters', (codeString, text) => {
      expect(errorOf('TLDREFUSED', { type: 'glyph', codeString })).toContain(`a glyph definition ${wordOfLetters(text)}`);
      expect(BlissSVGBuilder.isDefined('TLDREFUSED')).toBe(false);
    });

    it('still names the "/" where a glyph is a word written with one', () => {
      expect(errorOf('TLDREFUSED', { type: 'glyph', codeString: 'B313/B291' }))
        .toContain('cannot be a multi-character word (its codeString contains "/")');
    });

    it.each(['!a!', '!λ!', 'H;!λ!'])('accepts a glyph of %s, one letter whatever draws it', (codeString) => {
      expect(errorOf('TLDREFUSED', { type: 'glyph', codeString })).toBe('');
      BlissSVGBuilder.removeDefinition('TLDREFUSED');
    });

    it('refuses a shape that writes a letter, as one that names an X letter', () => {
      expect(errorOf('TLDREFUSED', { type: 'shape', codeString: '!a!' })).toContain('cannot reference externalGlyph "!a!"');
      expect(errorOf('TLDREFUSED', { type: 'shape', codeString: 'Xa' })).toContain('cannot reference externalGlyph "!a!"');
    });
  });

  describe('when patchDefinition() is handed a text', () => {
    it.each(['!Karl!', '!λμ!'])('refuses to make a typed glyph the text %s, naming it', (codeString) => {
      BlissSVGBuilder.define({ TLDPATCHED: { type: 'glyph', codeString: '!a!' } }, { overwrite: true });

      expect(() => BlissSVGBuilder.patchDefinition('TLDPATCHED', { codeString }))
        .toThrow(`a glyph definition ${wordOfLetters(codeString)}`);
      expect(BlissSVGBuilder.getDefinition('TLDPATCHED').codeString).toBe('!a!');
    });

    it('still names the "/" for a word written with one, and takes another letter', () => {
      BlissSVGBuilder.define({ TLDPATCHED: { type: 'glyph', codeString: '!a!' } }, { overwrite: true });

      expect(() => BlissSVGBuilder.patchDefinition('TLDPATCHED', { codeString: 'B313/B291' }))
        .toThrow('cannot be a multi-character word (its codeString contains "/")');
      BlissSVGBuilder.patchDefinition('TLDPATCHED', { codeString: '!b!' });
      expect(svgOf('TLDPATCHED')).toBe(svgOf('!b!'));
    });
  });
});
