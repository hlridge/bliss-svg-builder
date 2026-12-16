/**
 * Pins that a definition whose code string holds a bracket value with a `;`,
 * a `/`, a `:`, a `^` or a pair of brackets reads back from every save as the
 * drawing it was saved from.
 *
 * Covers:
 * - A bare alias and a typed glyph, each shape of code string, used alone, as
 *   a later part and in a word: the reading equals the one with a plain
 *   value, and each of the five saves (`toString()`, with `preserve`,
 *   `toJSON()`, with `preserve`, with `deep`) reloads to the same drawing
 *   wherever the plain value's does.
 * - A name for a word behind a bracket, refused as a later part: its save is
 *   the same text whatever the value holds.
 *
 * Does NOT cover:
 * - How such a definition reads from a string, see
 *   `BlissSVGBuilder.definition-brackets.test.js`.
 * - What the save of a refused part is, beyond that it does not depend on
 *   the value, see `BlissParser.part-slot-char-option.test.js`.
 * - How a value is written in a save, see
 *   `BlissSVGBuilder.option-value-bracket-spellings.test.js`.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

const VALUES = ['a[1]b', 'a[1;2]b', '"a;b"', 'a/b', 'https://e.com/a', 'a:5', '"a;;b"', 'a^'];
const PLAIN = 'a1b';
const SHAPES = {
  'a character bracket': (v) => `[data-x=${v}]C8`,
  'a part bracket': (v) => `[data-x=${v}]>C8`,
  'a character bracket and a part bracket': (v) => `[data-x=${v}][data-y=${v}]>C8`,
  'a part bracket on a later part': (v) => `S8;[data-x=${v}]>C8`,
  'two options in a part bracket on a later part': (v) => `S8;[data-x=${v};data-z=1]>C8`,
  'a doubled part bracket': (v) => `[data-x=${v}]>[data-y=${v}]>C8`,
  'a character bracket on a word': (v) => `[data-x=${v}]B313/B291`,
};
const KINDS = {
  'a bare alias': (codeString) => ({ codeString }),
  'a typed glyph': (codeString) => ({ type: 'glyph', codeString }),
};
const PLACES = [(code) => code, (code) => `S8;${code}`, (code) => `B313/${code}`];
const SAVES = [
  (builder) => builder.toString(),
  (builder) => builder.toString({ preserve: true }),
  (builder) => builder.toJSON(),
  (builder) => builder.toJSON({ preserve: true }),
  (builder) => builder.toJSON({ deep: true }),
];
// A typed glyph is one character, so the shape that is a word is a bare
// alias only.
const ROWS = Object.keys(KINDS).flatMap((kind, kindIndex) =>
  Object.keys(SHAPES)
    .filter((shape) => !(kind === 'a typed glyph' && shape === 'a character bracket on a word'))
    .flatMap((shape, shapeIndex) =>
      VALUES.map((value, valueIndex) => [kind, shape, value, `DBS${kindIndex}X${shapeIndex}X${valueIndex}`])));

const defined = new Set();
const define = (name, definition) => {
  defined.add(name);
  return BlissSVGBuilder.define({ [name]: definition }, { overwrite: true });
};

// What is drawn: the box, each path, and how many values arrive on the drawing.
const drawnOf = (builder) => {
  const svg = builder.svgCode;
  return {
    viewBox: svg.match(/viewBox="([^"]*)"/)[1],
    paths: [...svg.matchAll(/ d="([^"]*)"/g)].map((match) => match[1]),
    values: [...svg.matchAll(/data-[xyz]="[^"]*"/g)].length,
  };
};
// A reading and what each save of it reloads to: whether it is the same
// drawing.
const reloadsOf = (input) => {
  const builder = new BlissSVGBuilder(input);
  const drawn = drawnOf(builder);
  return {
    reports: builder.warnings.map((warning) => warning.code),
    drawn,
    reloadsAsDrawn: SAVES.map((save) => JSON.stringify(drawnOf(new BlissSVGBuilder(save(builder)))) === JSON.stringify(drawn)),
  };
};

describe('BlissSVGBuilder definition brackets saves', () => {
  afterAll(() => defined.forEach((name) => BlissSVGBuilder.removeDefinition(name)));

  describe('when the code string holds a value that would split it', () => {
    it.each(ROWS)('reads %s of %s holding %s, and reloads each save of it, as with a plain value', (kind, shape, value, name) => {
      expect(define(name, KINDS[kind](SHAPES[shape](value))).errors).toEqual([]);
      expect(define(`${name}P`, KINDS[kind](SHAPES[shape](PLAIN))).errors).toEqual([]);

      expect(PLACES.map((place) => reloadsOf(place(name))))
        .toEqual(PLACES.map((place) => reloadsOf(place(`${name}P`))));
    });
  });

  describe('when a name for a word behind a bracket is refused as a later part', () => {
    it.each([
      ['a character bracket', (v) => `[data-x=${v}]DBSWORD`],
      ['a doubled character bracket', (v) => `[color=red][data-x=${v}]DBSWORD`],
    ])('saves the refused part alike whatever the value in %s holds', (label, shape) => {
      // pins the part bracket that leads a named code string told by
      // counting: told by a "]>" or a ">" further into the text, a
      // character bracket holding one was taken for a part bracket, and the
      // save of the refused part came out empty
      const value = 'a[1]>b';
      define('DBSWORD', { codeString: 'B313/B291' });
      define('DBSNAMED', { codeString: shape(value) });
      define('DBSNAMEDP', { codeString: shape(PLAIN) });
      const [held, plain] = [new BlissSVGBuilder('S8;DBSNAMED'), new BlissSVGBuilder('S8;DBSNAMEDP')];

      expect(held.warnings.map((warning) => warning.code)).toEqual(plain.warnings.map((warning) => warning.code));
      expect(held.toString()).toBe(plain.toString().replace(PLAIN, value));
      expect(held.toString()).toContain('DBSWORD');
    });
  });

  describe('when a save of such a definition is read back', () => {
    it.each([
      ['a bare alias', { codeString: 'B313;[color=red;stroke-width=1]>B81' }],
      ['a typed glyph', { type: 'glyph', codeString: 'S8;[color=red;stroke-width=1]>C8' }],
    ])('reloads every save of %s with two options in a part bracket to the drawing saved', (kind, definition) => {
      define('DBSTWOKEYS', definition);

      const read = reloadsOf('DBSTWOKEYS');
      expect(read.reports).toEqual([]);
      expect(read.drawn.paths).toHaveLength(2);
      expect(read.reloadsAsDrawn).toEqual([true, true, true, true, true]);
    });
  });
});
