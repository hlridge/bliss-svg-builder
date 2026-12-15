import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { leadingOptionBracket, optionBracketEnds } from '../src/lib/bliss-constants.js';
import { SEED } from './utils/property-arbitraries.js';

/**
 * Pins two laws of option values for GENERATED text. This file uses
 * property-based testing (fast-check); a fixed seed and fixed run counts make
 * it a deterministic gate, and a failure prints a shrunk counterexample.
 *
 * Covers:
 * - Any value given as data, on the whole line and on a character, reads
 *   back from its save as itself. The save is refused nothing, and is
 *   reported only where the value holds what looks like the start of another
 *   option or bracket (`AMBIGUOUS_OPTION_VALUE`).
 * - A word whose option bracket reads with no report reads the same whatever
 *   is written behind it: nothing later in the input reaches into it.
 * - The two readers of where a bracket ends (one from the bracket's own `[`,
 *   one over a whole text) give the same end for every `[` of any text.
 *
 * Does NOT cover:
 * - Which spelling a save picks for a given value, see
 *   `BlissSVGBuilder.option-value-bracket-spellings.test.js`.
 * - A word that is reported alone: a bracket left open by a `[` on its own
 *   runs on to a later `]` on its own, see
 *   `BlissSVGBuilder.option-value-bracket-pairs.test.js`.
 * - Captions written as blocks, see
 *   `BlissSVGBuilder.caption-saves.property.test.js`.
 */

const SAVE_RUNS = 3000;
const TAIL_RUNS = 3000;
const READER_RUNS = 5000;

const charactersArb = (alphabet, maxLength) => fc.array(fc.constantFrom(...alphabet), { maxLength })
  .map((characters) => characters.join(''));

const valueArb = charactersArb(['a', ' ', "'", '"', '[', ']', ';', '\\', '|', '=', 'u005D', 'u005c', '\\u005B', '[3]'], 10);
const bracketTextArb = charactersArb(['[', ']', '[', ']', 'a', '"', "'", ';', '=', '\\', '>'], 24);
const firstValueArb = charactersArb(['a', ' ', "'", '"', '[', ']', ';', '\\', '='], 7);

const KNOWN_TAILS = [
  '//B291', "//[caption=the dogs']|B291", '//[caption=he said "no"]|B291', "//[grid']|B291", '//[grid"]|B291',
  '//[caption=see [4]"]|B291', "//[caption=see [4]']|B291", '//[caption=:]]|B291', "//[caption=a';color=red]|B291",
  "//[data-t=the dogs']B291", "//B291{the dogs'; and cats :]}", '//B291{he said "no"]}', '//B291;B81',
  "//B291//[caption=un po']|B313", '//B291]', "//B291']", '//B291"]', "//B291';x]", '//B291[', "//B291'", '//B291"',
];
const tailArb = fc.oneof(
  fc.constantFrom(...KNOWN_TAILS),
  charactersArb(['B291', ' ', "'", '"', '[', ']', ';', '\\', '|', '/', '{', '}', '!', '=', 'caption', '>'], 8).map((tail) => `//${tail}`),
);

// What can be said of a value with no knowledge of how it is written: only a
// value that holds a `;` or a `]` and a `=` somewhere behind it can look like
// the start of another option or bracket.
const mayLookLikeTwo = (value) => /[;\]][^]*=/.test(value);

const expectSaveToReadBack = (builder, value) => {
  const saved = builder.toString();
  const reloaded = new BlissSVGBuilder(saved);
  const codes = reloaded.warnings.map((warning) => warning.code);
  expect(reloaded.toJSON(), saved).toEqual(builder.toJSON());
  expect(reloaded.toString(), saved).toBe(saved);
  expect(codes.filter((code) => code !== 'AMBIGUOUS_OPTION_VALUE'), saved).toEqual([]);
  expect(mayLookLikeTwo(value) ? [] : codes, saved).toEqual([]);
};

describe('BlissSVGBuilder option-value saves laws', { tags: ['@property'] }, () => {
  describe('when any value is given as data', () => {
    it('reads the save of a value on the whole line back as the value', () => {
      fc.assert(fc.property(valueArb, (value) => {
        const builder = new BlissSVGBuilder('B313', { svgTitle: value });
        fc.pre(builder.warnings.length === 0 && builder.toJSON().options.svgTitle === value);
        expectSaveToReadBack(builder, value);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });

    it('reads the save of a value on a character back as the value', () => {
      fc.assert(fc.property(valueArb, (value) => {
        const builder = new BlissSVGBuilder('B313/B291');
        builder.glyph(0).setOptions({ 'data-note': value });
        fc.pre(builder.warnings.length === 0 && builder.toJSON().groups[0].glyphs[0].options?.['data-note'] === value);
        expectSaveToReadBack(builder, value);
      }), { seed: SEED, numRuns: SAVE_RUNS });
    });
  });

  describe('when a bracket is read from its own start and from the whole text', () => {
    it('ends at the same place for every [ of the text', () => {
      fc.assert(fc.property(bracketTextArb, (text) => {
        const fromStart = [...text].map((character, index) => (leadingOptionBracket(text.slice(index))?.bracket.length ?? -1 - index) + index);
        expect(fromStart, text).toEqual(optionBracketEnds(text));
      }), { seed: SEED, numRuns: READER_RUNS });
    });
  });

  describe('when a word that reads with no report is followed by any text', () => {
    it('reads the word the same as it reads alone', () => {
      fc.assert(fc.property(firstValueArb, tailArb, (value, tail) => {
        const first = `[caption=${value}]|B313`;
        const alone = new BlissSVGBuilder(first);
        fc.pre(alone.warnings.length === 0);
        const followed = new BlissSVGBuilder(first + tail);
        expect(followed.toJSON().groups[0], first + tail).toEqual(alone.toJSON().groups[0]);
        expect(followed.toJSON().options, first + tail).toEqual(alone.toJSON().options);
      }), { seed: SEED, numRuns: TAIL_RUNS });
    });
  });
});
