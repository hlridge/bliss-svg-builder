import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that a character whose first part is refused where it stands is saved
 * so that every save reloads refused: the same picture, the same report.
 *
 * Covers:
 * - A text of several letters written as a part (`;!AB!`, `;XAB`): the string
 *   keeps the `;` of the slot, and a composition object keeps the text whole,
 *   so neither save reads back as the letters drawn.
 * - A name of a word and a kerning marker written as a part (`;RPS_WORD`,
 *   `;AK:1`): the string keeps the `;`, without which the name reads as the
 *   word and the marker as kerning.
 * - A refused text left alone in its character when the part beside it is
 *   removed: saved the same way.
 * - A refused first part with more parts after it (`;RPS_WORD;B81`): the
 *   same.
 * - Controls: an unknown code, one letter and a built-in code written in a
 *   slot read the same written alone, and are saved without the `;`.
 *
 * Does NOT cover:
 * - A refused part in a later slot (`B291;!AB!`), which a save has always
 *   written in its slot, see `BlissSVGBuilder.text-letter-saves.test.js`.
 * - The `;NAME` a `preserve` save writes for a name that draws, see
 *   `BlissSVGBuilder.alias-in-part-slot.test.js`.
 * - A token that is no code at all, dropped with its character from every
 *   save, see `BlissSVGBuilder.malformed-retention.test.js`.
 * - Which part of a text is refused where, see
 *   `BlissParser.part-slot-char-option.test.js`.
 */

const reportsOf = (builder) => builder.warnings.map(({ code, source }) => [code, source]);
const shownBy = (builder) => [builder.svgCode, reportsOf(builder)];
const strings = (builder) => [builder.toString(), builder.toString({ preserve: true })];
// The picture and the reports of a builder made from each of the four saves.
const reloadsOf = (builder) => [...strings(builder), builder.toJSON(), builder.toJSON({ preserve: true })]
  .map((save) => shownBy(new BlissSVGBuilder(save)));

describe('BlissSVGBuilder refused part saves', () => {
  beforeAll(() => {
    const { errors } = BlissSVGBuilder.define({ RPS_WORD: { codeString: 'B313/B291' } });
    expect(errors).toEqual([]);
  });
  afterAll(() => BlissSVGBuilder.removeDefinition('RPS_WORD'));

  describe('when a text of several letters is the only part of its character', () => {
    it.each([
      [';!AB!', ';!AB!', '!AB!'],
      [';XAB', ';!AB!', '!AB!'],
      [';!hello!', ';!hello!', '!hello!'],
      ['B313/;!AB!/B291', 'B313/;!AB!/B291', '!AB!'],
    ])('writes %s as %s in both strings', (input, written, source) => {
      const builder = new BlissSVGBuilder(input);
      expect(strings(builder)).toEqual([written, written]);
      expect(reportsOf(builder)).toEqual([['WORD_AS_PART', source]]);
    });

    it.each([[';!AB!'], [';XAB'], [';!hello!'], ['B313/;!AB!/B291']])('reloads %s refused from each of its four saves', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(reloadsOf(builder)).toEqual(Array(4).fill(shownBy(builder)));
    });

    it('keeps the text whole in an object, and reads it back whole', () => {
      // regression: the object reader split the refused text into letters and
      // drew every letter but the first
      const builder = new BlissSVGBuilder(';!hello!');
      const reloaded = new BlissSVGBuilder(builder.toJSON());
      expect(reloaded.toJSON()).toEqual(builder.toJSON());
      expect(reloaded.toJSON().groups[0].glyphs).toHaveLength(1);
    });

    it.each([
      ['its error alone', { error: 'refused' }],
      ['its warning code alone', { errorCode: 'WORD_AS_PART' }],
    ])('keeps an object text whole that states %s', (_, stated) => {
      // pins each field as a stated refusal on its own; an only-one-of-them
      // mutant survived the saves above, which state both
      const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text: 'AB', ...stated }] }] }] });
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
      expect(reportsOf(builder)).toEqual([['WORD_AS_PART', '!AB!']]);
    });

    it('still reads an object text that states no refusal as its letters', () => {
      const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text: 'AB' }] }] }] });
      expect(builder.toString()).toBe('!AB!');
      expect(builder.warnings).toEqual([]);
    });
  });

  describe('when a refused text is left alone by removing the part beside it', () => {
    it('writes it in its slot and reloads refused from each save', () => {
      const builder = new BlissSVGBuilder('!Karl!;B81');
      builder.glyph(0).part(1).remove();
      expect(strings(builder)).toEqual([';!Karl!', ';!Karl!']);
      expect(reloadsOf(builder)).toEqual(Array(4).fill(shownBy(builder)));
    });
  });

  describe('when a name that reads otherwise alone is the only part of its character', () => {
    it.each([
      [';RPS_WORD', ';RPS_WORD', [['WORD_AS_PART', 'RPS_WORD']]],
      [';AK:1', ';AK:1', [['UNKNOWN_CODE', 'AK']]],
      [';RK:-2', ';RK:-2', [['UNKNOWN_CODE', 'RK']]],
      [';AK:1///B431', ';AK:1///B431', [['UNKNOWN_CODE', 'AK']]],
      [';RPS_WORD;B81', ';RPS_WORD;B81', [['WORD_AS_PART', 'RPS_WORD']]],
      [';AK:1;B291', ';AK:1;B291', [['UNKNOWN_CODE', 'AK']]],
    ])('writes %s as %s and reloads it refused from each save', (input, written, reports) => {
      const builder = new BlissSVGBuilder(input);
      expect(strings(builder)).toEqual([written, written]);
      expect(reportsOf(builder)).toEqual(reports);
      expect(reloadsOf(builder)).toEqual(Array(4).fill(shownBy(builder)));
    });
  });

  describe('when the part reads the same written alone', () => {
    it.each([
      [';ZZ9', 'ZZ9'],
      [';ZZ9:2,3', 'ZZ9:2,3'],
      [';!a!', '!a!'],
      [';B291', 'B291'],
      [';ZZ9;B291', 'ZZ9;B291'],
      [';!AB!;B81', '!AB!;B81'],
      ['B291;AK:1', 'B291;AK:1'],
    ])('writes %s as %s, without the slot', (input, written) => {
      const builder = new BlissSVGBuilder(input);
      expect(strings(builder)).toEqual([written, written]);
      expect(reloadsOf(builder)).toEqual(Array(4).fill(shownBy(builder)));
    });
  });
});
