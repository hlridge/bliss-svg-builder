import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that the letters of a text go through the API as any character does:
 * a call that adds, replaces, removes or styles a letter leaves the builder
 * holding what the string that writes the same thing holds, drawn, saved and
 * reported alike.
 *
 * Covers:
 * - One letter handed to each call that takes a character (`addGlyph`,
 *   `insertGlyph`, `replaceGlyph`, `replace`) or a part (`addPart`,
 *   `insertPart`, `replacePart`, `replace`), on a handle and on the builder,
 *   with a bracket, a position, a caption block, a head mark or the options
 *   argument.
 * - A character whose leading part a call changes: drawn, spaced and kerned
 *   as the letter or the Bliss character that leads it now, with a JSON that
 *   reads back as drawn (a character put together from parts has no code of
 *   its own, so its JSON is not the string's).
 * - A letter removed, a letter given options or indicators, and a word of
 *   letters split, merged and merged in from another builder.
 * - A whole text handed to a call that takes a word.
 * - A text of several letters handed to a call that takes one character
 *   (throws, builder untouched) or one part (kept and refused in the words
 *   and the stored form of the string reader).
 *
 * Does NOT cover:
 * - The tree a written text makes, see `BlissSVGBuilder.text-letters.test.js`;
 *   how letters are saved, see `BlissSVGBuilder.text-letter-saves.test.js`.
 * - What a handle reads from a letter beside its snapshot, see
 *   `ElementHandle.parity.test.js`.
 * - The same part edits on X letters, digits and punctuation, see
 *   `BlissSVGBuilder.edited-character-layout.test.js`.
 * - A caption block on a code handed to a call, see
 *   `ElementHandle.captions.test.js`.
 *
 * The cases are it.each tables (the guide's sanctioned inline-table form),
 * one row a call, which takes the file past the ~30-test soft cap.
 */

// What a builder draws, saves and reports.
const shown = (builder) => ({
  svg: builder.svgCode,
  string: builder.toString(),
  json: builder.toJSON(),
  warnings: builder.warnings,
});

// The builder a call leaves, started from a string.
const edited = (start, edit) => {
  const builder = new BlissSVGBuilder(start);
  edit(builder);
  return builder;
};

const SAME_AS_WRITTEN = 'leaves what %s writes after %s on %s';
const expectSameAsWritten = (written, _call, start, edit) => {
  expect(shown(edited(start, edit))).toEqual(shown(new BlissSVGBuilder(written)));
};

describe('ElementHandle text letters', () => {
  describe('when a call adds one letter as a character', () => {
    it.each([
      ['B313/!a!', 'group.addGlyph(!a!)', 'B313', (b) => b.group(0).addGlyph('!a!')],
      ['B313/[caption=name]!a!', 'group.addGlyph(!a!{name})', 'B313', (b) => b.group(0).addGlyph('!a!{name}')],
      ['B313/[color=red]!a!', 'group.addGlyph(!a!, { color })', 'B313', (b) => b.group(0).addGlyph('!a!', { color: 'red' })],
      ['B313/[color=red]!a!:2,3', 'group.addGlyph([color=red]!a!:2,3)', 'B313', (b) => b.group(0).addGlyph('[color=red]!a!:2,3')],
      ['B313/!a!;B81', 'group.addGlyph(!a!;B81)', 'B313', (b) => b.group(0).addGlyph('!a!;B81')],
      ['B313/!a!^', 'group.addGlyph(!a!^)', 'B313', (b) => b.group(0).addGlyph('!a!^')],
      ['!a!/B313', 'group.insertGlyph(0, !a!)', 'B313', (b) => b.group(0).insertGlyph(0, '!a!')],
      ['B313/!a!', 'builder.addGlyph(!a!)', 'B313', (b) => b.addGlyph('!a!')],
      ['!a!', 'builder.addGlyph(!a!)', 'an empty builder', (b) => b.addGlyph('!a!')],
      ['!Karl!', 'group.addGlyph(!l!)', '!Kar!', (b) => b.group(0).addGlyph('!l!')],
      ['!Karl!', 'group.insertGlyph(1, !a!)', '!Krl!', (b) => b.group(0).insertGlyph(1, '!a!')],
      // pins the pair kerning of a letter put between two letters (T A, A V)
      ['!TAV!', 'group.insertGlyph(1, !A!)', '!TV!', (b) => b.group(0).insertGlyph(1, '!A!')],
    ])(SAME_AS_WRITTEN, (written, call, start, edit) => {
      expectSameAsWritten(written, call, start === 'an empty builder' ? '' : start, edit);
    });
  });

  describe('when a call replaces a character by a letter, or a letter by a character', () => {
    it.each([
      ['B313/!a!', 'group.replaceGlyph(1, !a!)', 'B313/B291', (b) => b.group(0).replaceGlyph(1, '!a!')],
      ['!Korl!', 'group.replaceGlyph(1, !o!)', '!Karl!', (b) => b.group(0).replaceGlyph(1, '!o!')],
      ['!Korl!', 'glyph.replace(!o!)', '!Karl!', (b) => b.glyph(1).replace('!o!')],
      ['!K!/B313/!rl!', 'glyph.replace(B313)', '!Karl!', (b) => b.glyph(1).replace('B313')],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);
  });

  describe('when a call adds one letter as a part', () => {
    it.each([
      ['B313;!a!', 'glyph.addPart(!a!)', 'B313', (b) => b.glyph(0).addPart('!a!')],
      ['B313;!a!:3,0', 'glyph.addPart(!a!:3,0)', 'B313', (b) => b.glyph(0).addPart('!a!:3,0')],
      ['B313;[color=red]>!a!', 'glyph.addPart([color=red]>!a!)', 'B313', (b) => b.glyph(0).addPart('[color=red]>!a!')],
      ['B313;[color=red]>!a!', 'glyph.addPart(!a!, { color })', 'B313', (b) => b.glyph(0).addPart('!a!', { color: 'red' })],
      ['B313;[caption=n]>!a!', 'glyph.addPart(!a!{n})', 'B313', (b) => b.glyph(0).addPart('!a!{n}')],
      ['!a!;!b!:3,0', 'glyph.addPart(!b!:3,0)', '!a!', (b) => b.glyph(0).addPart('!b!:3,0')],
      ['!a!;B81', 'glyph.addPart(B81)', '!a!', (b) => b.glyph(0).addPart('B81')],
      ['!K!/!a!;B81/!rl!', 'glyph.addPart(B81)', '!Karl!', (b) => b.glyph(1).addPart('B81')],
      ['!a!;B313', 'glyph.insertPart(0, !a!)', 'B313', (b) => b.glyph(0).insertPart(0, '!a!')],
      ['!a!;B81', 'glyph.replacePart(0, !a!)', 'B313;B81', (b) => b.glyph(0).replacePart(0, '!a!')],
      ['B313;!a!', 'glyph.replacePart(1, !a!)', 'B313;B81', (b) => b.glyph(0).replacePart(1, '!a!')],
      ['B313;!a!', 'part.replace(!a!)', 'B313;B81', (b) => b.glyph(0).part(1).replace('!a!')],
      ['B313;!a!', 'group.addPart(!a!)', 'B313', (b) => b.group(0).addPart('!a!')],
      ['B313;!a!', 'builder.addPart(!a!)', 'B313', (b) => b.addPart('!a!')],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);
  });

  describe('when a call changes the part that leads a character', () => {
    it.each([
      // each row stands beside a V, which an A kerns under and a T does not:
      // pins the character spaced and kerned by the part that leads it now
      ['!AV!', 'glyph.replacePart(0, !A!)', 'B313/!V!', (b) => b.glyph(0).replacePart(0, '!A!')],
      ['!AV!', 'part.replace(!A!)', 'B313/!V!', (b) => b.glyph(0).part(0).replace('!A!')],
      ['!A!;B86/!V!', 'glyph.insertPart(0, !A!)', 'B86/!V!', (b) => b.glyph(0).insertPart(0, '!A!')],
      ['!AV!', 'glyph.removePart(0)', 'H;!A!/!V!', (b) => b.glyph(0).removePart(0)],
      ['!AV!', 'part.remove()', 'H;!A!/!V!', (b) => b.glyph(0).part(0).remove()],
      ['!AV!', 'part.detach()', 'H;!A!/!V!', (b) => b.glyph(0).part(0).detach()],
      ['B313/!V!', 'glyph.replacePart(0, B313)', '!AV!', (b) => b.glyph(0).replacePart(0, 'B313')],
      ['B313/!V!', 'part.replace(B313)', '!AV!', (b) => b.glyph(0).part(0).replace('B313')],
      ['!TV!', 'glyph.replacePart(0, !T!)', '!AV!', (b) => b.glyph(0).replacePart(0, '!T!')],
      ['!AV!', 'builder.addPart(!A!) and addGlyph(!V!)', 'an empty builder', (b) => b.addPart('!A!').addGlyph('!V!')],
    ])('draws and saves what %s writes after %s on %s', (written, _call, start, edit) => {
      const builder = edited(start === 'an empty builder' ? '' : start, edit);
      const { json: _json, ...drawnAndSaved } = shown(builder);
      const { json: _writtenJson, ...writtenDrawnAndSaved } = shown(new BlissSVGBuilder(written));
      expect(drawnAndSaved).toEqual(writtenDrawnAndSaved);
      expect(new BlissSVGBuilder(builder.toJSON()).svgCode).toBe(builder.svgCode);
    });

    it('reports no letter on a character emptied of its letter', () => {
      const builder = edited('!TAV!', (b) => b.glyph(1).part(0).detach());
      expect([builder.glyph(1).char, builder.glyph(1).isExternalGlyph, builder.glyph(1).isText]).toEqual(['', false, false]);
      expect(builder.toString()).toBe('!TV!');
    });

    it('reads the letter a part call puts first, on the character and on its handle', () => {
      const builder = edited('B313/!V!', (b) => b.glyph(0).replacePart(0, '!A!'));
      expect([builder.glyph(0).char, builder.glyph(0).isExternalGlyph, builder.glyph(0).isText]).toEqual(['A', true, true]);
    });
  });

  describe('when a call removes a letter', () => {
    it.each([
      ['!Krl!', 'group.removeGlyph(1)', '!Karl!', (b) => b.group(0).removeGlyph(1)],
      ['!Krl!', 'glyph.remove()', '!Karl!', (b) => b.glyph(1).remove()],
      ['!Krl!', 'glyph.detach()', '!Karl!', (b) => b.glyph(1).detach()],
      ['!Krl!', 'part.remove()', '!Karl!', (b) => b.glyph(1).part(0).remove()],
      ['!Krl!', 'glyph.removePart(0)', '!Karl!', (b) => b.glyph(1).removePart(0)],
      ['!TV!', 'group.removeGlyph(1)', '!TAV!', (b) => b.group(0).removeGlyph(1)],
      ['H', 'glyph.removePart(1)', 'H;!a!', (b) => b.glyph(0).removePart(1)],
      ['!a!', 'glyph.removePart(1)', '!a!;B81', (b) => b.glyph(0).removePart(1)],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);
  });

  describe('when a call sets or removes options on a letter', () => {
    it.each([
      ['!K!/[color=red]!a!/!rl!', 'glyph.setOptions({ color })', '!Karl!', (b) => b.glyph(1).setOptions({ color: 'red' })],
      ['!K!/[color=red]>!a!/!rl!', 'part.setOptions({ color })', '!Karl!', (b) => b.glyph(1).part(0).setOptions({ color: 'red' })],
      ['[color=red]|!Karl!', 'group.setOptions({ color })', '!Karl!', (b) => b.group(0).setOptions({ color: 'red' })],
      ['[color=red]!Karl!', 'setOptions({ color }) on each letter', '!Karl!', (b) => [0, 1, 2, 3].forEach((i) => b.glyph(i).setOptions({ color: 'red' }))],
      ['!K!/[x=2]!a!/!rl!', 'glyph.setOptions({ x })', '!Karl!', (b) => b.glyph(1).setOptions({ x: 2 })],
      ['[color=red]!K!/!a!/[color=red]!rl!', 'glyph.removeOptions(color)', '[color=red]!Karl!', (b) => b.glyph(1).removeOptions('color')],
      ['[color=red]!K!/!a!/[color=red]!rl!', 'glyph.clearOptions()', '[color=red]!Karl!', (b) => b.glyph(1).clearOptions()],
      ['!Kar!/[color=red]!l!^', 'headGlyph().setOptions({ color })', '!Karl!^', (b) => b.group(0).headGlyph().setOptions({ color: 'red' })],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);
  });

  describe('when a word of letters is split, merged or given indicators', () => {
    it.each([
      ['!Ka!//!rl!', 'group.splitAt(2)', '!Karl!', (b) => b.group(0).splitAt(2)],
      ['!Karl!', 'group.mergeWithNext()', '!Ka!//!rl!', (b) => b.group(0).mergeWithNext()],
      ['!Ka!', 'builder.splitAt(1)', '!Ka!//!rl!', (b) => b.splitAt(1)],
      ['!Ka!//!rl!', 'builder.merge(a builder of !rl!)', '!Ka!', (b) => b.merge(new BlissSVGBuilder('!rl!'))],
      ['!a!;B81', 'glyph.applyIndicators(B81)', '!a!', (b) => b.glyph(0).applyIndicators('B81')],
      ['!K!/!a!;B81/!rl!', 'glyph.applyIndicators(B81)', '!Karl!', (b) => b.glyph(1).applyIndicators('B81')],
      ['!Karl!;;B81', 'group.applyIndicators(B81)', '!Karl!', (b) => b.group(0).applyIndicators('B81')],
      ['!Karl!', 'group.clearIndicators()', '!Karl!;;B81', (b) => b.group(0).clearIndicators()],
      ['!a!', 'glyph.clearIndicators()', '!a!;B81', (b) => b.glyph(0).clearIndicators()],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);
  });

  describe('when a whole text is handed to a call that takes a word', () => {
    it.each([
      ['B313//!Karl!', 'builder.addGroup(!Karl!)', 'B313', (b) => b.addGroup('!Karl!')],
      ['B313//!Karl!{hi}', 'builder.addGroup(!Karl!{hi})', 'B313', (b) => b.addGroup('!Karl!{hi}')],
      ['B313//[color=red]!Karl!^', 'builder.addGroup([color=red]!Karl!^)', 'B313', (b) => b.addGroup('[color=red]!Karl!^')],
      ['B313//!Karl!;;B81', 'builder.addGroup(!Karl!;;B81)', 'B313', (b) => b.addGroup('!Karl!;;B81')],
      ['B313//[color=red]|!Karl!', 'builder.addGroup(!Karl!, { color })', 'B313', (b) => b.addGroup('!Karl!', { color: 'red' })],
      ['!Karl!//B313', 'builder.insertGroup(0, !Karl!)', 'B313', (b) => b.insertGroup(0, '!Karl!')],
      ['!Karl!//B291', 'builder.replaceGroup(0, !Karl!)', 'B313//B291', (b) => b.replaceGroup(0, '!Karl!')],
      ['!Karl!', 'builder.replaceElement(0, !Karl!)', 'B313', (b) => b.replaceElement(0, '!Karl!')],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);
  });

  describe('when a text of several letters is handed to a call that takes one character', () => {
    it.each([
      ['group.addGlyph', (b) => b.group(0).addGlyph('!ab!')],
      ['group.insertGlyph', (b) => b.group(0).insertGlyph(0, '!ab!')],
      ['group.replaceGlyph', (b) => b.group(0).replaceGlyph(0, '!ab!')],
      ['glyph.replace', (b) => b.glyph(0).replace('!ab!')],
      ['builder.addGlyph', (b) => b.addGlyph('!ab!')],
    ])('throws from %s, as for any word, and leaves the builder as it was', (_call, edit) => {
      const builder = new BlissSVGBuilder('B313');
      expect(() => edit(builder)).toThrow('Expected a single glyph, but code "!ab!" produced 2 glyphs');
      expect(shown(builder)).toEqual(shown(new BlissSVGBuilder('B313')));
    });
  });

  describe('when a text of several letters is handed to a call that takes one part', () => {
    it.each([
      ['B313;!ab!', 'glyph.addPart(!ab!)', 'B313', (b) => b.glyph(0).addPart('!ab!')],
      ['!ab!;B313', 'glyph.insertPart(0, !ab!)', 'B313', (b) => b.glyph(0).insertPart(0, '!ab!')],
      ['!ab!;B81', 'glyph.replacePart(0, !ab!)', 'B313;B81', (b) => b.glyph(0).replacePart(0, '!ab!')],
      ['B313;!ab!', 'part.replace(!ab!)', 'B313;B81', (b) => b.glyph(0).part(1).replace('!ab!')],
      ['B313;!ab!', 'group.addPart(!ab!)', 'B313', (b) => b.group(0).addPart('!ab!')],
      ['B313;!ab!', 'builder.addPart(!ab!)', 'B313', (b) => b.addPart('!ab!')],
      ['B313;[color=red]>!ab!:3,0', 'glyph.addPart([color=red]>!ab!:3,0)', 'B313', (b) => b.glyph(0).addPart('[color=red]>!ab!:3,0')],
      ['B313;[color=red]>!ab!', 'glyph.addPart(!ab!, { color })', 'B313', (b) => b.glyph(0).addPart('!ab!', { color: 'red' })],
      ['B313;[caption=n]>!ab!', 'glyph.addPart(!ab!{n})', 'B313', (b) => b.glyph(0).addPart('!ab!{n}')],
      ['B313;!a b!', 'glyph.addPart(!a b!)', 'B313', (b) => b.glyph(0).addPart('!a b!')],
      ['B313;!λμ!', 'glyph.addPart(!λμ!)', 'B313', (b) => b.glyph(0).addPart('!λμ!')],
    ])(SAME_AS_WRITTEN, expectSameAsWritten);

    it('refuses it in the words the string reader uses, quoting the text as written', () => {
      const builder = edited('B313', (b) => b.glyph(0).addPart('[color=red]>!ab!:3,0'));
      expect(builder.warnings).toEqual([{
        code: 'WORD_AS_PART',
        message: 'Multi-character text "ab" is a word and cannot be composed with ;',
        source: '!ab!',
      }]);
    });

    it.each([
      ['a head mark', '!ab!^'],
      ['a list of word indicators', '!ab!;;B81'],
      ['word options', '[color=red]|!ab!'],
      ['a further character', '!ab!/B313'],
    ])('keeps a text that writes %s the word it is for any code', (_label, code) => {
      // control: what a word carries above its parts stays with the word, so
      // such a text is held as any word handed to a part call is
      const builder = edited('B313', (b) => b.glyph(0).addPart(code));
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['WORD_AS_PART', code]]);
      expect(builder.toString()).toBe(`B313;${code}`);
    });

    it('reports what the text\'s bracket holds that cannot be read, as the string reader does', () => {
      // pins the reports of the reading that refuses the text reaching the
      // builder: without them a dropped option was dropped in silence
      const builder = edited('B313', (b) => b.glyph(0).addPart('[x=a]>!ab!'));
      const written = new BlissSVGBuilder('B313;[x=a]>!ab!');
      const reported = (b) => b.warnings.map((warning) => [warning.code, warning.source]).sort();
      expect(reported(builder)).toEqual([['MALFORMED_COORDINATES', 'x=a'], ['WORD_AS_PART', '!ab!']]);
      expect(reported(builder)).toEqual(reported(written));
    });

    it('refuses letters typed as X codes in the same words, quoting their text spelling', () => {
      // X letters are read as the text they spell, so the refusal is the text's
      const builder = edited('B313', (b) => b.glyph(0).addPart('Xab'));
      expect(builder.warnings).toEqual([{
        code: 'WORD_AS_PART',
        message: 'Multi-character text "ab" is a word and cannot be composed with ;',
        source: '!ab!',
      }]);
    });

    it('keeps the refusal once the part beside the text is removed, as on any word in a part', () => {
      // note: a part call takes parts away and makes no characters, so the
      // text stays the one refused part it was read as (as `XKarl;B81` does).
      // It is saved in its slot: written bare, the text would read back as
      // the word, drawn (see `BlissSVGBuilder.refused-part-saves.test.js`).
      const builder = edited('!Karl!;B81', (b) => b.glyph(0).removePart(1));
      expect(builder.warnings.map((warning) => [warning.code, warning.source])).toEqual([['WORD_AS_PART', '!Karl!']]);
      expect(builder.toString()).toBe(';!Karl!');
      expect(builder.groups[0].children).toHaveLength(1);
    });
  });
});
