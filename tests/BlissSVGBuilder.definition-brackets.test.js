/**
 * Pins that a definition's code string reads its option brackets as the same
 * text typed as input does: the brackets are found first (in pairs, quote
 * marks wrapping a value), and only then is the text split into words,
 * characters and parts.
 *
 * Covers:
 * - Whatever a value holds (a `;`, `/`, `:`, `^`, `>`, a pair of brackets, a
 *   quoted `;`), a definition reads as it does holding a plain value, in
 *   every shape of code string and every place of use; typed text likewise.
 * - The ordinary cases behind a name: two options in one part bracket, a
 *   link, a quoted note, a pair of brackets holding a `;`.
 * - A bracket on its own in a value, reported in a definition as typed.
 * - What `define()` registers and refuses once its guards read a code string
 *   as a use does.
 * - A word break written `/SP/` in such a code string, stored as `//`, and
 *   an `/SP/` inside a value, stored as written.
 * - A position on a word alias whose first part holds `:` and a digit in a
 *   value.
 *
 * Does NOT cover:
 * - The saves of such a definition, see
 *   `BlissSVGBuilder.definition-brackets-saves.test.js`.
 * - Where a bracket ends in typed text, see
 *   `BlissSVGBuilder.option-value-bracket-pairs.test.js`.
 * - A character bracket leading a one-character code string as the
 *   definition's own options, see
 *   `BlissSVGBuilder.code-string-own-bracket.test.js`.
 * - A doubled bracket baked in a definition used as a later part, see
 *   `BlissParser.part-slot-char-option.test.js`.
 * - A caret inside a value of a definition's part bracket, see
 *   `BlissSVGBuilder.definition-head-marker.test.js`.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

// note: the spelling of a `]` on its own is built here, never typed: a tool
// that writes this file may turn the typed spelling into the bracket itself
const CLOSE = String.fromCharCode(92) + 'u005D';
// [the value as written in the bracket, the value it is read as]
const VALUES = [
  ['a[1]b', 'a[1]b'], ['a[1]>b', 'a[1]>b'], ['a[1;2]b', 'a[1;2]b'], ['a[1/2]b', 'a[1/2]b'],
  ['[1]', '[1]'], ['a[[1]]b', 'a[[1]]b'], ['a[1]b[2]', 'a[1]b[2]'],
  [`"a${CLOSE}b"`, 'a]b'], [`"a${CLOSE}>b"`, 'a]>b'],
  ['"a;b"', 'a;b'], ['"a/b"', 'a/b'], ['a>b', 'a>b'],
  ['https://e.com/a', 'https://e.com/a'], ['a/b', 'a/b'], ['a//b', 'a//b'], ['"a;;b"', 'a;;b'],
  ['a:5', 'a:5'], ['a^', 'a^'], ['a b', 'a b'], ['a!b!', 'a!b!'], ['a{b}', 'a{b}'],
];
const PLAIN = 'a1b';
const SHAPES = {
  'a character bracket': (v) => `[data-x=${v}]C8`,
  'a part bracket': (v) => `[data-x=${v}]>C8`,
  'a character bracket and a part bracket': (v) => `[data-x=${v}][data-y=${v}]>C8`,
  'a part bracket on a later part': (v) => `S8;[data-x=${v}]>C8`,
  'two options in a part bracket on a later part': (v) => `S8;[data-x=${v};data-y=${v}]>C8`,
  'a doubled part bracket': (v) => `[data-x=${v}]>[data-y=${v}]>C8`,
  'a doubled character bracket': (v) => `[data-x=${v}][data-y=${v}]C8`,
  'a word bracket': (v) => `[data-x=${v}]|C8`,
  'a character bracket on a word': (v) => `[data-x=${v}]B313/B291`,
};
const PLACES = [
  (code) => code, (code) => `${code};S8`, (code) => `S8;${code}`, (code) => `B313/${code}`,
  (code) => `B313//${code}`, (code) => `B313;;${code}`, (code) => `[color=red]${code}`,
  (code) => `S8;[color=red]>${code}`,
];
const MATRIX = Object.keys(SHAPES).flatMap((shape, shapeIndex) =>
  VALUES.map(([written, read], valueIndex) => [shape, written, read, `DB${shapeIndex}X${valueIndex}`]));

const defined = new Set();
const define = (name, definition) => {
  defined.add(name);
  return BlissSVGBuilder.define({ [name]: definition }, { overwrite: true });
};
const storedAs = (name, codeString) => {
  define(name, { codeString });
  return BlissSVGBuilder.getDefinition(name)?.codeString;
};

const unescaped = (text) => text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// What a reading comes to: the codes reported, the paths drawn, and how many
// of the values written on a part or character arrive as `read`, how many not.
const readingOf = (input, read) => {
  const builder = new BlissSVGBuilder(input);
  const svg = builder.svgCode;
  const found = [...svg.matchAll(/data-[xy]="([^"]*)"/g)].map((match) => unescaped(match[1]));
  return {
    reports: builder.warnings.map((warning) => warning.code),
    paths: (svg.match(/<path/g) ?? []).length,
    valuesRead: found.filter((value) => value === read).length,
    valuesReadOtherwise: found.filter((value) => value !== read).length,
  };
};
// The reports with what each quotes, and what is drawn with its styling.
const drawingOf = (input) => {
  const builder = new BlissSVGBuilder(input);
  const svg = builder.svgCode;
  return {
    reports: builder.warnings.map((warning) => [warning.code, warning.source]),
    paths: (svg.match(/<path/g) ?? []).length,
    styling: [...svg.matchAll(/ (data-(?!generator)[a-z]+|href|stroke-width|fill|stroke)="([^"]*)"/g)]
      .map(([, name, value]) => `${name}=${unescaped(value)}`),
    titles: [...svg.matchAll(/<title>([^<]*)<\/title>/g)].map((match) => unescaped(match[1])),
  };
};

describe('BlissSVGBuilder definition brackets', () => {
  afterAll(() => defined.forEach((name) => BlissSVGBuilder.removeDefinition(name)));

  describe('when an option value in the code string holds what would split it', () => {
    it.each(MATRIX)('reads %s holding %s as it reads one holding a plain value, in every place of use', (shape, written, read, name) => {
      expect(define(name, { codeString: SHAPES[shape](written) }).errors).toEqual([]);
      expect(define(`${name}P`, { codeString: SHAPES[shape](PLAIN) }).errors).toEqual([]);

      expect(PLACES.map((place) => readingOf(place(name), read)))
        .toEqual(PLACES.map((place) => readingOf(place(`${name}P`), PLAIN)));
    });

    // note: the typed side is what the definition is measured against; it
    // reads every value alike, and this row keeps that visible beside the
    // definition's
    it.each(MATRIX)('reads the typed text of %s holding %s as it reads one holding a plain value', (shape, written, read) => {
      expect(PLACES.map((place) => readingOf(place(SHAPES[shape](written)), read)))
        .toEqual(PLACES.map((place) => readingOf(place(SHAPES[shape](PLAIN)), PLAIN)));
    });
  });

  describe('when a name stands for a code string with a bracket', () => {
    it('draws both options of a part bracket on a later part', () => {
      // regression: the code string was split at the bracket's `;` before
      // the bracket was read, so nothing was drawn and each half was reported
      // as an unknown code
      define('DBTWOKEYS', { codeString: 'B313;[color=red;stroke-width=1]>B81' });
      const builder = new BlissSVGBuilder('DBTWOKEYS');

      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B313;[color=red;stroke-width=1]>B81').svgCode);
      expect(builder.svgCode).toContain('stroke-width="1"');
      expect(builder.svgCode).toContain('stroke="red"');
      expect(builder.toString()).toBe('B313;[color=red;stroke-width=1]>B81');
    });

    it.each([
      ['two options in a part bracket', '[color=red;stroke-width=1]>B81'],
      ['a link', '[href=https://example.com/heart]B313'],
      ['a pair of brackets in a note', '[data-note=see [3]]B313'],
      ['a quoted note holding a ;', 'B313;[data-note="first; second"]>B81'],
      ['a pair of brackets holding a ;', '[data-note=as shown [Smith 2020; Jones 2021]]>B313'],
      ['a pair in the first of a doubled part bracket', '[data-x=a[1]b]>[fill=green]>C8'],
      ['a pair in a character bracket on a word', '[data-note=see [3]]B313/B291'],
      ['a : and a digit in a value on a word', '[title=at 12:30]>B291/B313'],
      ['a quoted ;; in a value', '[data-note="a;;b"]B313'],
      ['a caret before a ; in a value', '[title=a^;color=red]>B313'],
      ['a / in a value on a later part', 'B313;[data-path=a/b]>B81'],
    ])('draws and reports %s as the same text typed', (label, codeString) => {
      expect(define('DBEXAMPLE', { codeString }).errors).toEqual([]);

      expect(drawingOf('DBEXAMPLE')).toEqual(drawingOf(codeString));
    });

    it.each([
      ['two options in a part bracket', '[color=red;stroke-width=1]>B81'],
      ['a pair of brackets holding a ;', '[data-note=as shown [Smith 2020; Jones 2021]]>B313'],
      ['a pair in the first of a doubled part bracket', '[data-x=a[1]b]>[fill=green]>C8'],
      ['a caret before a ; in a value', '[title=a^;color=red]>B313'],
    ])('draws and reports %s as the same text typed where it is a later part', (label, codeString) => {
      define('DBLATER', { codeString });

      expect(drawingOf('S8;DBLATER')).toEqual(drawingOf(`S8;${codeString}`));
    });

    it('keeps the value a link is, with its two / and its :', () => {
      define('DBLINK', { codeString: '[href=https://example.com/heart]B313' });
      const builder = new BlissSVGBuilder('B313/DBLINK');

      expect(builder.warnings).toEqual([]);
      expect(builder.svgCode).toContain('href="https://example.com/heart"');
      expect(builder.toString()).toBe('B313/[href=https://example.com/heart]>B313');
    });

    it('reads a name for a word behind a character bracket as that word', () => {
      // pins the word found behind the bracket that leads the code string: a
      // position moves the word, and a part bracket on the name is misplaced
      define('DBTWOCHARS', { codeString: 'B313/B291' });
      define('DBDECORATED', { codeString: '[color=green]DBTWOCHARS' });
      const placed = new BlissSVGBuilder('DBDECORATED:1,2');

      expect(placed.warnings).toEqual([]);
      expect(placed.toString()).toBe('[color=green]B313:1,2/B291');
      expect(drawingOf('[fill=blue]>DBDECORATED').reports).toEqual([['MISPLACED_PART_OPTION', 'DBDECORATED']]);
    });

    it('reports the second of a doubled part bracket whose first holds a pair, and draws the part', () => {
      define('DBDOUBLED', { codeString: '[data-x=a[1]b]>[fill=green]>C8' });

      const drawing = drawingOf('DBDOUBLED');

      expect(drawing.reports).toEqual([['MULTIPLE_OPTION_BRACKETS', '[fill=green]']]);
      expect(drawing.paths).toBe(1);
      expect(drawing.styling).toContain('data-x=a[1]b');
      expect(drawing.styling).not.toContain('fill=green');
    });
  });

  describe('when a bracket stands on its own in a value of the code string', () => {
    // note: a bracket on its own ends the option bracket early in typed text,
    // and what is left behind it is read as the code; a definition reads the
    // same, so its part is reported and not drawn
    it.each([
      ['a ] in a part bracket', '[data-x=1]b]>C8'],
      ['a ] in a part bracket on a later part', 'S8;[data-x=1]b]>C8'],
      ['a [ in a part bracket on a later part', 'S8;[data-x=a[b]>C8'],
    ])('reports %s as the same text typed does, and draws as much', (label, codeString) => {
      expect(define('DBALONE', { codeString }).errors).toEqual([]);
      const typed = drawingOf(codeString);

      expect(typed.reports.map(([code]) => code)).toContain('UNKNOWN_CODE');
      expect(drawingOf('DBALONE')).toEqual(typed);
    });
  });

  describe('when define() judges a code string with a bracket', () => {
    it.each([
      ['a bare alias of a word with a : and a digit in a value', { codeString: '[title=a:5]>B291/B313' }],
      ['a bare alias with a quoted ;; in a value', { codeString: '[data-note="a;;b"]B313' }],
      ['a typed glyph with a / in a value', { type: 'glyph', codeString: '[data-path=a/b]>B313' }],
      ['a typed glyph with a quoted ;; in a value', { type: 'glyph', codeString: '[data-note="a;;b"]>B313' }],
      ['a shape with a / in a value', { type: 'shape', codeString: '[data-path=a/b]>C8' }],
    ])('registers %s', (label, definition) => {
      // regression: each was refused for what its value holds (a word with an
      // internal coordinate, a word-level indicator, a word)
      expect(define('DBGUARDED', definition)).toMatchObject({ defined: ['DBGUARDED'], errors: [] });
      expect(BlissSVGBuilder.getDefinition('DBGUARDED').codeString).toBe(definition.codeString);
      expect(new BlissSVGBuilder('DBGUARDED').warnings).toEqual([]);
    });

    it('refuses a typed glyph that bakes an indicator behind a part bracket of two options', () => {
      // regression: the guard read the bracket's halves as two codes that
      // name nothing, so the indicator behind it escaped the check, and
      // every use of the glyph failed
      const result = define('DBBAKED', { type: 'glyph', codeString: 'B313;[color=red;fill=blue]>B81' });

      expect(result.defined).toEqual([]);
      expect(result.errors.join(' | ')).toContain('a glyph definition cannot bake in an indicator');
    });

    it('still refuses a word, a word-level indicator and a baked indicator written outside a bracket', () => {
      const word = define('DBWORD', { type: 'glyph', codeString: '[data-path=a/b]>B313/B291' });
      const list = define('DBLIST', { codeString: '[data-note="a;;b"]B313;;B81' });
      const baked = define('DBBAKEDPLAIN', { type: 'glyph', codeString: '[data-path=a/b]>B313;B81' });

      expect(word.errors.join(' | ')).toContain('cannot be a multi-character word (its codeString contains "/")');
      expect(list.errors.join(' | ')).toContain('cannot contain a word-level indicator (";;")');
      expect(baked.errors.join(' | ')).toContain('a glyph definition cannot bake in an indicator');
    });

    it('refuses a typed glyph that bakes an indicator, or names a word, behind two brackets', () => {
      // pins every leading bracket stepped over where a slot's code is read:
      // behind one bracket only, the second was taken for the code
      define('DBTWOCHARS', { codeString: 'B313/B291' });
      const baked = define('DBBAKEDTWO', { type: 'glyph', codeString: 'S8;[color=red][fill=green]B81' });
      const word = define('DBWORDTWO', { type: 'glyph', codeString: '[color=red][fill=green]DBTWOCHARS' });

      expect(baked.errors.join(' | ')).toContain('a glyph definition cannot bake in an indicator');
      expect(word.errors.join(' | ')).toContain('cannot reference bare "DBTWOCHARS"');
    });

    it('reads no word out of a typed glyph whose code string starts with a bracket that is never closed', () => {
      // pins the brackets leading a reference counted in pairs: read up to
      // the first "]", the word behind was found, and a ; part on the name
      // was reported as misplaced on a word
      define('DBTWOCHARS', { codeString: 'B313/B291' });
      define('DBOPEN', { type: 'glyph', codeString: '[[a]DBTWOCHARS' });

      expect(drawingOf('DBOPEN;S8').reports).toEqual([['UNKNOWN_CODE', '[[a]DBTWOCHARS']]);
    });

    it('still refuses a name that its own code string names behind a bracket', () => {
      const result = define('DBCYCLE', { codeString: 'B313;[data-note="a;b"]>DBCYCLE' });

      expect(result.errors.join(' | ')).toContain('circular reference detected');
    });

    it.each([
      ['behind an empty option region', 'DBEMPTYSELF', '>DBEMPTYSELF'],
      ['behind an empty option region and a part bracket', 'DBEMPTYBRACKETSELF', '>[x=1]>DBEMPTYBRACKETSELF'],
    ])('refuses a name that its own code string names %s', (label, name, codeString) => {
      // regression: the cycle check read the slot with its leading > as a code
      // that names nothing, so the definition registered and every use threw
      const result = define(name, { codeString });

      expect(result.defined).toEqual([]);
      expect(result.errors.join(' | ')).toContain('circular reference detected');
    });

    it('refuses a name that its own code string names behind a bracket and with a head marker', () => {
      // pins the head marker cut off a referenced slot before the cycle check
      const result = define('DBHEADSELF', { codeString: 'B313/[x=1]>DBHEADSELF^' });

      expect(result.errors.join(' | ')).toContain('circular reference detected');
    });

    it('reads no code out of a value: a name written only inside a bracket is no reference', () => {
      // note: the value names the definition itself and an indicator; neither
      // is a code the definition draws
      const self = define('DBSELF', { codeString: '[data-note=see DBSELF;title=DBSELF/B81]>B313' });
      const glyph = define('DBNAMED', { type: 'glyph', codeString: '[data-note=B81;title=a/B81]>B313' });

      expect(self.errors).toEqual([]);
      expect(glyph.errors).toEqual([]);
    });
  });

  describe('when a report quotes text that holds a bracket', () => {
    it('quotes every bracket of a later part as written', () => {
      // pins each bracket of a slot put back, not only the first
      define('DBTWOBRACKETS', { codeString: 'B313;[color=red][fill=blue]C8' });

      expect(drawingOf('S8;DBTWOBRACKETS').reports.slice(0, 2)).toEqual([
        ['MISPLACED_CHARACTER_OPTION', '[color=red][fill=blue]C8'],
        ['MISPLACED_CHARACTER_OPTION', '[color=red][fill=blue]C8'],
      ]);
    });

    it('reads a caption block of a later part as part of its slot', () => {
      // pins the caption block set aside with the brackets where a code
      // string is read as parts: left in, the word behind it was found
      define('DBCAPWORD', { codeString: 'B313/B291' });
      define('DBCAPPART', { codeString: '[x=1]>DBCAPWORD{cap}' });

      expect(drawingOf('S8;DBCAPPART').reports).toEqual([['UNKNOWN_CODE', 'DBCAPWORD{cap}']]);
    });

    it.each([
      ['on a word alias', 'DBWORDALIAS;[fill=blue]>B9'],
      ['on a part bracket over an alias of one character', '[color=red]>DBCHARALIAS;[fill=blue]>B9'],
    ])('names a dropped part with its bracket as written, %s', (label, input) => {
      // regression: the message quoted the parser's stand-in for the bracket
      define('DBWORDALIAS', { codeString: 'B313/B291' });
      define('DBCHARALIAS', { codeString: 'B313' });
      const [warning] = new BlissSVGBuilder(input).warnings;

      expect(warning.code).toBe('MISPLACED_CHARACTER_INDICATOR');
      expect(warning.message).toContain('(;[fill=blue]>B9)');
    });
  });

  describe('when a code string with a bracket writes a word break as /SP/', () => {
    it.each([
      ['an unquoted value', '[data-path=a/SP/b]B313', '[data-path=a/SP/b]B313', 'a/SP/b'],
      ['an unquoted value, beside a word break', '[data-path=a/SP/b]B313/SP/B291', '[data-path=a/SP/b]B313//B291', 'a/SP/b'],
      ['a quoted value, beside a word break', '[data-path="a/SP/b"]B313/SP/B291', '[data-path="a/SP/b"]B313//B291', 'a/SP/b'],
      ['a pair of brackets in a value', '[data-path=a[/SP/]b]B313/SP/B291', '[data-path=a[/SP/]b]B313//B291', 'a[/SP/]b'],
      ['a part bracket behind the word break', 'B313/SP/[data-path=a/SP/b]>B291', 'B313//[data-path=a/SP/b]>B291', 'a/SP/b'],
    ])('stores the /SP/ in %s as written and the one outside a bracket as //', (label, codeString, stored, value) => {
      // regression: the /SP/ in an unquoted value was stored as //, and a
      // quote mark anywhere left every /SP/ of the code string unread
      expect(storedAs('DBSPACE', codeString)).toBe(stored);
      expect(drawingOf('DBSPACE')).toEqual(drawingOf(codeString));
      expect(drawingOf('DBSPACE').styling).toContain('data-path=' + value);
    });

    it('reads /SP/ as a word break beside a value that holds a quote mark it is not wrapped in', () => {
      expect(storedAs('DBSPACEQUOTE', "[caption=it's]B313/SP/B291")).toBe("[caption=it's]B313//B291");
    });

    it('stores the same through patchDefinition()', () => {
      define('DBSPACEPATCH', { codeString: 'B313' });
      BlissSVGBuilder.patchDefinition('DBSPACEPATCH', { codeString: '[data-path="a/SP/b"]B313/SP/B291' });

      expect(BlissSVGBuilder.getDefinition('DBSPACEPATCH').codeString).toBe('[data-path="a/SP/b"]B313//B291');
    });

    it('leaves a code string that holds a reserved character and a quote mark as written', () => {
      // note: nothing can be set aside in a code string that holds a reserved
      // character, so a quote mark in it may wrap a value: it is not rewritten
      const reserved = String.fromCharCode(0xFDD0) + '0' + String.fromCharCode(0xFDD1);
      const codeString = '[data-path="a/SP/b"]B313/SP/' + reserved;

      expect(storedAs('DBSPACERESERVED', codeString)).toBe(codeString);
    });
  });

  describe('when a word alias whose first part holds : and a digit in a value is given a position', () => {
    it('moves the word by the position, as with a plain value', () => {
      // regression: the position was dropped with no report, since the value
      // was taken for a coordinate the first part already carries
      define('DBPART', { codeString: '[title=a:5]>B291' });
      define('DBWORDALIAS', { codeString: '[color=red]DBPART/B313' });
      define('DBPARTP', { codeString: '[title=a5]>B291' });
      define('DBWORDALIASP', { codeString: '[color=red]DBPARTP/B313' });
      const moved = new BlissSVGBuilder('DBWORDALIAS:3');
      const unmoved = new BlissSVGBuilder('DBWORDALIAS');
      const viewBoxOf = (builder) => builder.svgCode.match(/viewBox="([^"]*)"/)[1];

      expect(moved.warnings).toEqual([]);
      expect(viewBoxOf(moved)).toBe(viewBoxOf(new BlissSVGBuilder('DBWORDALIASP:3')));
      expect(viewBoxOf(moved)).not.toBe(viewBoxOf(unmoved));
      expect(moved.toString()).toBe('[color=red][title=a:5]>B291:3/B313');
    });
  });
});
