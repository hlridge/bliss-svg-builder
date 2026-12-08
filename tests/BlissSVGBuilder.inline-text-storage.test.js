import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { TEXT_PART_CODE } from '../src/lib/bliss-constants.js';

/**
 * Pins how an inline text is kept: one character for each letter, whose one
 * part holds the letter under a code name the library keeps to itself and
 * never shows.
 *
 * Covers:
 * - A composition object with a whole text in one part: read without a
 *   warning as one character a letter, saved as `!text!` in both saves and
 *   as `{ text }` a letter in `toJSON()`.
 * - The same text written in a string: one stored form for both routes.
 * - What an element reports for a text part: empty `codeName`, the letter as
 *   the character's `char`, an external glyph, `isText` on the character and
 *   on no other element.
 * - The reserved code name absent from every save, the picture and the
 *   snapshot, also after `splitAt`, `mergeWithNext` and `replaceGlyph`.
 * - A text with no spelling (`!...!` has no second form) handed over in an
 *   object: the character is left out and reported. One letter in a later
 *   part or inside a part: read as the part it is.
 * - The reserved code name is no definition: `isDefined`, `getDefinition`
 *   and `listDefinitions` do not know it.
 *
 * Does NOT cover:
 * - How letters are joined in a save and read back from an object, see
 *   `BlissSVGBuilder.text-letter-saves.test.js`.
 * - Where a text opens and closes in a string, see
 *   `bliss-text-scanner.rules.test.js`; what the parser makes of it, see
 *   `BlissParser.inline-text.test.js`.
 * - Drawing: until its letters are drawn a text part is an empty shape.
 */

const textCharacter = (text) => ({ parts: [{ text }] });
const karlAlone = () => ({ groups: [{ glyphs: [textCharacter('Karl')] }] });
const manNamedKarl = () => ({
  groups: [{ glyphs: [{ codeName: 'B513', parts: [{ codeName: 'B513' }] }, textCharacter('Karl')] }],
});

// Everything a caller can read from a builder, as one text.
const everythingShown = (builder) => [
  builder.toString(),
  builder.toString({ preserve: true }),
  JSON.stringify(builder.toJSON()),
  JSON.stringify(builder.snapshot()),
  JSON.stringify(builder.warnings),
  builder.svgCode,
].join('\n');

describe('BlissSVGBuilder inline text storage', () => {
  describe('when a composition object holds a text part', () => {
    it('reads it without a warning', () => {
      expect(new BlissSVGBuilder(karlAlone()).warnings).toEqual([]);
      expect(new BlissSVGBuilder(manNamedKarl()).warnings).toEqual([]);
    });

    it('saves it between its marks, in both saves', () => {
      const builder = new BlissSVGBuilder(manNamedKarl());
      expect(builder.toString()).toBe('B513/!Karl!');
      expect(builder.toString({ preserve: true })).toBe('B513/!Karl!');
      expect(new BlissSVGBuilder(karlAlone()).toString()).toBe('!Karl!');
    });

    it('writes it to JSON as one character a letter, each the text alone', () => {
      expect(new BlissSVGBuilder(manNamedKarl()).toJSON().groups[0].glyphs.slice(1)).toEqual([
        { parts: [{ text: 'K' }] }, { parts: [{ text: 'a' }] }, { parts: [{ text: 'r' }] }, { parts: [{ text: 'l' }] },
      ]);
    });

    it('reads its own JSON back to the same JSON', () => {
      const json = new BlissSVGBuilder(manNamedKarl()).toJSON();
      expect(new BlissSVGBuilder(json).toJSON()).toEqual(json);
    });

    it('refuses a text of several letters that a further part follows, and keeps what was written', () => {
      // a text of several letters is a word, and a word takes no part
      const builder = new BlissSVGBuilder({
        groups: [{ glyphs: [{ options: { color: 'red' }, parts: [{ text: 'Karl', x: 2 }, { codeName: 'B81' }] }] }],
      });
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['WORD_AS_PART', '!Karl!']]);
      expect(builder.toString()).toBe('[color=red]!Karl!:2;B81');
    });

    it('keeps a position, an option and a further part on a letter', () => {
      const builder = new BlissSVGBuilder({
        groups: [{ glyphs: [{ options: { color: 'red' }, parts: [{ text: 'a', x: 2 }, { codeName: 'B81' }] }] }],
      });
      expect(builder.warnings).toEqual([]);
      expect(builder.toString()).toBe('[color=red]!a!:2;B81');
    });
  });

  describe('when the same text is written in a string', () => {
    it('stores what the object stores', () => {
      expect(new BlissSVGBuilder('B513/!Karl!').toJSON()).toEqual(new BlissSVGBuilder(manNamedKarl()).toJSON());
    });

    it('draws what the object draws', () => {
      expect(new BlissSVGBuilder('B513/!Karl!').svgCode).toBe(new BlissSVGBuilder(manNamedKarl()).svgCode);
    });
  });

  describe('when an element of a text character is read', () => {
    it('reports no code name, and the letter on the character alone', () => {
      const builder = new BlissSVGBuilder(manNamedKarl());
      const [character] = builder.query((element) => element.isGlyph && element.index === 1);
      expect([character.codeName, character.char]).toEqual(['', 'K']);
      expect(character.children.map((part) => [part.codeName, part.char])).toEqual([['', '']]);
      expect([builder.glyph(1).codeName, builder.glyph(1).char]).toEqual(['', 'K']);
      expect([builder.glyph(1).part(0).codeName, builder.glyph(1).part(0).char]).toEqual(['', '']);
    });

    it('reports an external glyph, which a letter is', () => {
      const builder = new BlissSVGBuilder(manNamedKarl());
      const [character] = builder.query((element) => element.isGlyph && element.index === 1);
      expect(character.isExternalGlyph).toBe(true);
      expect(builder.glyph(1).isExternalGlyph).toBe(true);
    });

    it('reports isText on the character, in the snapshot and on the handle', () => {
      const builder = new BlissSVGBuilder(manNamedKarl());
      const [character] = builder.query((element) => element.isGlyph && element.index === 1);
      expect(character.isText).toBe(true);
      expect(builder.glyph(1).isText).toBe(true);
    });

    it('reports isText false on every element that is not a text character', () => {
      const builder = new BlissSVGBuilder(manNamedKarl());
      const others = builder.query((element) => !(element.isGlyph && element.index >= 1));
      expect(new Set(others.map((element) => element.isText))).toEqual(new Set([false]));
      expect(builder.query((element) => element.isText).map((element) => element.char)).toEqual(['K', 'a', 'r', 'l']);
      expect([builder.group(0).isText, builder.glyph(0).isText, builder.glyph(0).part(0).isText, builder.glyph(1).part(0).isText])
        .toEqual([false, false, false, false]);
    });

    it('keeps isText on a text character whose text is refused as a word in a part', () => {
      // a text of several letters is a word, and a word takes no part
      const builder = new BlissSVGBuilder('B513/!Karl!;B81');
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['WORD_AS_PART', '!Karl!']]);
      expect(builder.glyph(1).isText).toBe(true);
      expect(builder.glyph(1).isExternalGlyph).toBe(false);
    });

    it('keeps isText on a letter that carries an indicator', () => {
      const builder = new BlissSVGBuilder('B513/!a!;B81');
      expect(builder.warnings).toEqual([]);
      expect(builder.glyph(1).isText).toBe(true);
      expect(builder.glyph(1).part(1).isText).toBe(false);
    });

    it('reports isText for letters typed as X codes, the text they are', () => {
      const letters = new BlissSVGBuilder('XKarl').query((element) => element.isText);
      expect(letters.map((element) => element.char)).toEqual(['K', 'a', 'r', 'l']);
    });

    it('takes the width of its run\'s box and draws its letters as a filled path', () => {
      const builder = new BlissSVGBuilder(karlAlone());
      // K, a, r and l are 3642 font units wide together, less 136 at each end.
      expect(builder.snapshot().width).toBeCloseTo((3642 - 272) / 356, 10);
      expect(builder.snapshot().width).toBe(new BlissSVGBuilder('!Karl!').snapshot().width);
      expect(builder.svgCode).toContain('<path stroke="none" fill="#000000" d="M');
      expect(builder.svgCode).not.toContain('<text');
    });
  });

  describe('when the reserved code name could show', () => {
    it.each([
      ['an object', () => new BlissSVGBuilder(manNamedKarl())],
      ['a string', () => new BlissSVGBuilder('B513/!Karl!//B291')],
      ['a text with a further part', () => new BlissSVGBuilder('!Karl!;B81')],
    ])('shows it nowhere for %s', (_label, build) => {
      expect(everythingShown(build())).not.toContain('\uFDD0');
    });

    it('is no definition a program can ask about', () => {
      expect(BlissSVGBuilder.isDefined(TEXT_PART_CODE)).toBe(false);
      expect(BlissSVGBuilder.getDefinition(TEXT_PART_CODE)).toBeNull();
      expect(BlissSVGBuilder.listDefinitions()).not.toContain(TEXT_PART_CODE);
    });

    it('holds the mark that keeps it from being typed', () => {
      // pins the premise of the rows above: without the mark they could not fail
      expect(TEXT_PART_CODE).toContain('\uFDD0');
    });

    it('shows it nowhere after a word is split before the text', () => {
      const builder = new BlissSVGBuilder('B513/!Karl!/B291');
      builder.group(0).splitAt(1);
      expect(builder.toString()).toBe('B513//!Karl!/B291');
      expect(everythingShown(builder)).not.toContain('\uFDD0');
      expect(builder.warnings).toEqual([]);
    });

    it('shows it nowhere after two words are merged', () => {
      const builder = new BlissSVGBuilder('B513//!Karl!');
      builder.group(0).mergeWithNext();
      expect(builder.toString()).toBe('B513/!Karl!');
      expect(everythingShown(builder)).not.toContain('\uFDD0');
      expect(builder.warnings).toEqual([]);
    });

    it('refuses to replace a character by a text of several letters, as by any word', () => {
      const builder = new BlissSVGBuilder('B513/B291');
      expect(() => builder.group(0).replaceGlyph(1, '!Karl!')).toThrow('Expected a single glyph, but code "!Karl!" produced 4 glyphs');
      expect(builder.toString()).toBe('B513/B291');
      builder.group(0).replaceGlyph(1, 'B313');
      expect(builder.toString()).toBe('B513/B313');
      expect(everythingShown(builder)).not.toContain('\uFDD0');
      expect(builder.warnings).toEqual([]);
    });

    it('reads a code name holding the mark as the unknown code it is', () => {
      const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ codeName: TEXT_PART_CODE }] }] }] });
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['UNKNOWN_CODE']);
      expect(everythingShown(builder)).not.toContain('\uFDD0');
    });

    it('names a letter as it is written when clearing indicators it does not have', () => {
      const onCharacter = new BlissSVGBuilder('!Karl!');
      onCharacter.group(0).glyph(0).clearIndicators();
      const onWord = new BlissSVGBuilder('!Karl!');
      onWord.group(0).clearIndicators();

      // the character asked is the K, as it is the XK of XKarl
      expect(onCharacter.warnings.map((w) => [w.code, w.source])).toEqual([['NOOP_INDICATOR_MUTATION', '!K!']]);
      expect(onWord.warnings.map((w) => [w.code, w.source])).toEqual([['NOOP_INDICATOR_MUTATION', '!K!']]);
    });
  });

  describe('when a method is handed a code that ends in a caption block', () => {
    it('refuses a text of several letters with a caption block, which is a word', () => {
      const builder = new BlissSVGBuilder('B291');

      expect(() => builder.group(0).addGlyph('!Karl!{name}')).toThrow('Expected a single glyph, but code "!Karl!{name}" produced 4 glyphs');
      expect(builder.toString()).toBe('B291');
      expect(builder.toJSON().groups[0].options).toBeUndefined();
    });

    it('still refuses a code that writes word options', () => {
      const builder = new BlissSVGBuilder('B291');

      expect(() => builder.group(0).addGlyph('[caption=name]|B313')).toThrow(/carries word-level options/);
    });
  });

  describe('when an object holds a text that has no spelling', () => {
    it.each([
      ['an empty text', ''],
      ['a closing mark before a character break', 'Hi!/Go'],
      ['a closing mark before a part', 'a!;b'],
      ['a number', 5],
      ['a reserved mark', 'a\uFDD0'],
    ])('leaves the character out for %s and reports it', (_label, text) => {
      const builder = new BlissSVGBuilder({
        groups: [{ glyphs: [{ codeName: 'B513', parts: [{ codeName: 'B513' }] }, textCharacter(text)] }],
      });
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([['MALFORMED_ELEMENT', 'groups[0].glyphs[1].parts[0]']]);
      expect(builder.toString()).toBe('B513');
    });

    it('says what the text needs', () => {
      const [warning] = new BlissSVGBuilder({ groups: [{ glyphs: [textCharacter('')] }] }).warnings;
      expect(warning.message).toBe('groups[0].glyphs[0].parts[0] holds a text that cannot be written between "!" marks (an empty one, one that is not a string, or one where a "!" is followed by "/", ";", "^", ":" or "{"), so its character is left out.');
    });

    it.each([
      ['as a second part', { parts: [{ codeName: 'B291' }, { text: 'a' }] }, 'B291;!a!'],
      // the parts below a part are taken as they stand, a letter as any other
      ['inside a part', { parts: [{ codeName: 'B291', parts: [{ text: 'a' }] }] }, 'B291'],
    ])('reads one letter %s as the part it is', (_label, character, saved) => {
      const builder = new BlissSVGBuilder({ groups: [{ glyphs: [character] }] });
      expect(builder.warnings).toEqual([]);
      expect(builder.toString()).toBe(saved);
      expect(builder.svgCode).toContain('<path stroke="none" fill="#000000" d="M');
    });

    it('leaves a part that has a code name of its own as it is read today', () => {
      const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ codeName: 'B313', text: '' }] }] }] });
      expect(builder.warnings).toEqual([]);
      expect(builder.toString()).toBe('B313');
    });
  });
});
