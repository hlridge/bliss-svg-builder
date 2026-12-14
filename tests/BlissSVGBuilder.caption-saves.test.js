import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins what `toString()` writes for a caption and for an inline text, in the
 * default save and in the save that keeps names: a word's caption as a block
 * after everything else the word writes wherever a block reads back as that
 * caption, and in the word's bracket where it does not.
 *
 * Covers:
 * - A word's caption as `{text}` after its characters, a head marker and a
 *   `;;` list, with nothing of it left in the word's bracket.
 * - The captions a block cannot hold (a `}` followed by `/` or `{`, a value
 *   that is no text), written in the word's bracket.
 * - `caption-span`, always in the word's bracket.
 * - The whole line's caption, a caption kept on a character or a part, and a
 *   caption on a word that holds no character.
 * - `omitOptions` and `clearAllOptions()`: a caption is an option whatever
 *   its spelling; an inline text is content and stays.
 * - Words with no space between them, written as one word with one caption.
 * - Each save read back to the same composition.
 *
 * Does NOT cover:
 * - Where a block opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - Random caption texts through both saves, see
 *   `BlissSVGBuilder.caption-saves.property.test.js`.
 * - Where a caption is stored and what is reported for it, see
 *   `BlissSVGBuilder.caption-storage.test.js`.
 */

const bothSaves = (builder) => [builder.toString(), builder.toString({ preserve: true })];
const captioned = (input, options) => {
  const builder = new BlissSVGBuilder(input);
  builder.group(0).setOptions(options);
  return builder;
};
const wordOf = (code, options) => ({ options, glyphs: [{ parts: [{ codeName: code }] }] });

describe('BlissSVGBuilder caption saves', () => {
  describe('when a word has a caption a block can hold', () => {
    it.each([
      ['name', 'B464', 'B464{name}'],
      ['a; b', 'B313', 'B313{a; b}'],
      ['', 'B313', 'B313{}'],
      [' hi ', 'B313', 'B313{ hi }'],
      ['a}', 'B313', 'B313{a}}'],
      ['a]|b', 'B313', 'B313{a]|b}'],
      ['[x=1]', 'B313', 'B313{[x=1]}'],
      ['"quoted"', 'B313', 'B313{"quoted"}'],
      ['wait! now', 'B313', 'B313{wait! now}'],
      ['a{b}c', 'B313', 'B313{a{b}c}'],
    ])('writes the caption %j on %s as %s, in both saves', (caption, word, saved) => {
      expect(bothSaves(captioned(word, { caption }))).toEqual([saved, saved]);
    });

    it('writes the block after a word-level indicator list', () => {
      expect(bothSaves(new BlissSVGBuilder('[caption=hi]|B313;;B86'))).toEqual(['B313;;B86{hi}', 'B313;;B86{hi}']);
    });

    it('writes the block after a head marker on the last character', () => {
      expect(new BlissSVGBuilder('[caption=hi]|B313/B291^').toString()).toBe('B313/B291^{hi}');
    });

    it('writes the block after a position and after an inline text', () => {
      expect(new BlissSVGBuilder('[caption=hi]|B313;B81:2,3').toString()).toBe('B313;B81:2,3{hi}');
      expect(new BlissSVGBuilder('[caption=hi]|B513/!Karl!').toString()).toBe('B513/!Karl!{hi}');
    });

    it('leaves every other option of the word in its bracket', () => {
      expect(bothSaves(new BlissSVGBuilder('[color=red;caption=hi;caption-span=2]|B313//B291')))
        .toEqual(['[color=red;caption-span=2]|B313{hi}//B291', '[color=red;caption-span=2]|B313{hi}//B291']);
    });

    it('keeps the word\'s position in its bracket', () => {
      expect(new BlissSVGBuilder('[x=2;caption=hi]|B313').toString()).toBe('[x=2]|B313{hi}');
    });

    it('writes a block on each captioned word of a line', () => {
      expect(new BlissSVGBuilder('[caption=a]|B313//B291//[caption=c]|B513').toString())
        .toBe('B313{a}//B291//B513{c}');
    });

    it('writes a caption a program hands in as a number as its text', () => {
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { caption: 5 })] });
      expect(bothSaves(builder)).toEqual(['B313{5}', 'B313{5}']);
    });

    it('keeps a line break in the block', () => {
      expect(captioned('B313', { caption: 'a\nb' }).toString()).toBe('B313{a\nb}');
    });
  });

  describe('when a word has a caption a block cannot hold', () => {
    it.each([
      ['a}/b', '[caption=a}/b]|B313'],
      ['a}{b', '[caption=a}{b]|B313'],
      ['a} /b', '[caption=a} /b]|B313'],
    ])('writes the caption %j in the word\'s bracket, as %s', (caption, saved) => {
      expect(bothSaves(captioned('B313', { caption }))).toEqual([saved, saved]);
    });

    it('writes it there with the count beside it', () => {
      expect(captioned('B313', { caption: 'a}/b', captionSpan: 3 }).toString())
        .toBe('[caption=a}/b;caption-span=3]|B313');
    });

    it('writes a bare caption, which holds no text, in the bracket', () => {
      expect(new BlissSVGBuilder('[caption]|B313').toString()).toBe('[caption]|B313');
    });

    it('writes a caption holding a mark the library keeps to itself in the bracket', () => {
      // the scanner reads the mark as another character, so a block would not read back
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { caption: 'a﷐b' })] });
      expect(builder.toString().startsWith('[caption=')).toBe(true);
    });

    it('writes the block form only where the word before it leaves the block whole', () => {
      // note: an unclosed "!" where a character starts is closed by the "!:" of the caption,
      // so a block after it would be read as part of an inline text. Only a
      // definition can put such a name in a save: a part named so with no
      // definition is no code, and is dropped with its character.
      BlissSVGBuilder.define({ '!abc': { type: 'glyph', codeString: 'B291' } });
      const builder = new BlissSVGBuilder({ groups: [wordOf('!abc', { caption: 'wait!: now' })] });
      const saves = bothSaves(builder);
      BlissSVGBuilder.removeDefinition('!abc');
      expect(saves).toEqual(['B291{wait!: now}', '[caption=wait!: now]|!abc']);
    });
  });

  describe('when caption-span is saved', () => {
    it('writes it in the word\'s bracket, with or without a caption', () => {
      expect(new BlissSVGBuilder('[caption-span=3]|B313').toString()).toBe('[caption-span=3]|B313');
      expect(captioned('B313//B291', { captionSpan: 2, caption: 'hi' }).toString())
        .toBe('[caption-span=2]|B313{hi}//B291');
    });
  });

  describe('when the caption is the whole line\'s', () => {
    it('writes it as the picture\'s option, never as a block', () => {
      expect(bothSaves(new BlissSVGBuilder('[caption="Hello; goodbye"]||B313')))
        .toEqual(['[caption="Hello; goodbye"]||B313', '[caption="Hello; goodbye"]||B313']);
      expect(new BlissSVGBuilder('[caption=hi]||B313').toString()).toBe('[caption=hi]||B313');
    });

    it('writes it beside a word\'s own block', () => {
      expect(new BlissSVGBuilder('[caption=line]||[caption=word]|B313').toString())
        .toBe('[caption=line]||B313{word}');
    });
  });

  describe('when a caption is kept on a character or a part', () => {
    it.each([
      ['[caption=a]B313/B291'],
      ['B313/[caption=a]B291'],
      ['B313;[caption=a]>B81'],
    ])('writes %s in that element\'s bracket, never as a block', (input) => {
      expect(bothSaves(new BlissSVGBuilder(input))).toEqual([input, input]);
    });

    it('writes a block read on an earlier character in that character\'s bracket', () => {
      expect(new BlissSVGBuilder('B313{a}/B291').toString()).toBe('[caption=a]B313/B291');
    });
  });

  describe('when a captioned word holds no character', () => {
    it.each([
      ['{hi}', '{hi}'],
      ['B313//{hi}', 'B313//{hi}'],
      ['B313//{hi}//B291', 'B313//{hi}//B291'],
      ['[color=red]|{hi}', '[color=red]|{hi}'],
    ])('writes %s as %s', (input, saved) => {
      expect(bothSaves(new BlissSVGBuilder(input))).toEqual([saved, saved]);
    });
  });

  describe('when options are left out of a save', () => {
    it('writes no caption in either spelling', () => {
      const builder = new BlissSVGBuilder('[caption=line]||[caption-span=2]|B313{hi}//[caption=a}/b]|B291//[caption=c]B513');
      expect(builder.toString({ omitOptions: true })).toBe('B313//B291//B513');
      expect(builder.toString({ omitOptions: true, preserve: true })).toBe('B313//B291//B513');
    });

    it('still writes an inline text, which is content', () => {
      expect(new BlissSVGBuilder('[color=red]|B513/!Karl!{hi}').toString({ omitOptions: true })).toBe('B513/!Karl!');
    });

    it('removes captions at every level when all options are cleared', () => {
      const builder = new BlissSVGBuilder('[caption=line]||B313{hi}//[caption=c]B513/!Karl!');
      builder.clearAllOptions();
      expect(builder.toString()).toBe('B313//B513/!Karl!');
      expect(JSON.stringify(builder.toJSON())).not.toContain('caption');
    });
  });

  describe('when an inline text is saved', () => {
    it.each([
      ['B513/!Karl!'],
      ['!Hi!!'],
      ['!a{b}!'],
    ])('writes %s as it was written, in both saves', (input) => {
      expect(bothSaves(new BlissSVGBuilder(input))).toEqual([input, input]);
    });

    it('writes XKarl as the text it is, in both saves', () => {
      expect(bothSaves(new BlissSVGBuilder('XKarl'))).toEqual(['!Karl!', '!Karl!']);
    });
  });

  describe('when words stand with no space between them', () => {
    it('writes them as one word under the first word\'s caption', () => {
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { caption: 'a' }), wordOf('B291', { caption: 'b' })] });
      expect(bothSaves(builder)).toEqual(['B313/B291{a}', 'B313/B291{a}']);
    });

    it('writes a later word\'s caption where the first word has none', () => {
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { color: 'red' }), wordOf('B291', { caption: 'b' })] });
      expect(builder.toString()).toBe('[color=red]|B313/B291{b}');
    });

    it('writes the count of the word whose caption it writes', () => {
      const laterCounted = new BlissSVGBuilder({
        groups: [wordOf('B313', { captionSpan: 4 }), wordOf('B291', { caption: 'b', captionSpan: 2 })],
      });
      expect(laterCounted.toString()).toBe('[caption-span=2]|B313/B291{b}');
      const laterUncounted = new BlissSVGBuilder({
        groups: [wordOf('B313', { captionSpan: 4 }), wordOf('B291', { caption: 'b' })],
      });
      expect(laterUncounted.toString()).toBe('B313/B291{b}');
    });

    it('writes the first word\'s count where no word has a caption', () => {
      const builder = new BlissSVGBuilder({ groups: [wordOf('B313', { captionSpan: 4 }), wordOf('B291', { captionSpan: 2 })] });
      expect(builder.toString()).toBe('[caption-span=4]|B313/B291');
    });
  });

  describe('when a save is read back', () => {
    it.each([
      ['B464{name}'],
      ['[caption=a}/b;caption-span=3]|B313'],
      ['B313;;B86{hi}'],
      ['B313{}'],
      ['B313{ hi }'],
      ['[color=red;caption-span=2]|B313{hi}//B291'],
      ['[caption="Hello; goodbye"]||B313'],
      ['[caption=a]B313/B291'],
      ['B513/!Karl!{my name}'],
      ['B313//{hi}//B291'],
      ['[color=red]|{hi}'],
      ['B313/B291^{hi}'],
    ])('reads %s back to the composition it was saved from', (input) => {
      const builder = new BlissSVGBuilder(input);
      for (const saved of bothSaves(builder)) {
        expect(new BlissSVGBuilder(saved).toJSON()).toEqual(builder.toJSON());
        expect(new BlissSVGBuilder(saved).toString()).toBe(saved);
      }
    });
  });
});
