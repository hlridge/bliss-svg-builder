/**
 * Pins what `define()` and `patchDefinition()` judge in a code string that
 * holds an inline text or a caption block: the code, never the content.
 *
 * Covers:
 * - A text in a bare alias: its `:`, `;;`, `/SP/`, quote and the alias's own
 *   name are content, and what is written on the text is still judged.
 * - A caption block in any definition: its `/` and `:` are content, and the
 *   code it follows is still judged (a word, a baked indicator, a cycle).
 * - A text in a typed glyph, which is not read as a text and is judged as
 *   written.
 * - The same judgements by `patchDefinition()`.
 *
 * Does NOT cover:
 * - What a definition holding a text or a block gives where it is used, see
 *   `BlissParser.inline-text.test.js` and `BlissParser.captions.test.js`.
 * - The guards themselves on a code string with no text and no block, see
 *   `BlissSVGBuilder.define.test.js`.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

const defined = new Set();
const define = (name, definition) => {
  defined.add(name);
  return BlissSVGBuilder.define({ [name]: definition }, { overwrite: true });
};
const errorOf = (name, definition) => define(name, definition).errors.join(' | ');
const storedAs = (name, codeString) => {
  define(name, { codeString });
  return BlissSVGBuilder.getDefinition(name)?.codeString;
};

describe('BlissSVGBuilder definition regions', () => {
  afterAll(() => defined.forEach((name) => BlissSVGBuilder.removeDefinition(name)));

  describe('when a bare alias holds a text', () => {
    it.each([
      ['a time', 'B513/!12:30!'],
      ['a doubled semicolon', 'B513/!a;;b!'],
      ['its own name', 'B513/!x;REGIONTEXT;y!'],
    ])('accepts %s in the text', (label, codeString) => {
      expect(define('REGIONTEXT', { codeString }).errors).toEqual([]);
      expect(BlissSVGBuilder.getDefinition('REGIONTEXT').codeString).toBe(codeString);
    });

    it('keeps /SP/ in the text as written and reads the one outside it as a word break', () => {
      expect(storedAs('REGIONSPACE', 'B513/!a/SP/b!/SP/B313')).toBe('B513/!a/SP/b!//B313');
    });

    it('reads /SP/ as a word break beside a text that holds a quote', () => {
      expect(storedAs('REGIONQUOTE', "B513/!it's!/SP/B313")).toBe("B513/!it's!//B313");
    });

    it('reads /SP/ as a word break behind an option bracket that holds a quote', () => {
      // regression: a quote mark in a bracket left every /SP/ of the code
      // string unread, so the stored word break was one no use could resolve
      expect(storedAs('REGIONQUOTED', '[color="red"]B313/SP/!t!')).toBe('[color="red"]B313//!t!');
    });

    it('rewrites nothing by a text in a code string that holds a reserved character', () => {
      // note: a reserved character could pass for a text set aside, so such a code string is read as before
      const token = String.fromCharCode(0xFDD0) + '0' + String.fromCharCode(0xFDD1);

      expect(storedAs('REGIONRESERVED', 'B313/' + token + '/SP/!a!')).toBe('B313/' + token + '//!a!');
    });

    it('refuses a position written on a text inside a word', () => {
      expect(errorOf('REGIONPLACED', { codeString: '!Karl!:2,0/B313' })).toContain('cannot have internal coordinates');
    });

    it('names the "/" where the text with a position is one letter of a word', () => {
      expect(errorOf('REGIONPLACED', { codeString: '!a!:2,0/B313' }))
        .toContain('word definitions (containing /) cannot have internal coordinates');
    });

    it('refuses a position on a text of several letters, which is a word, naming the text', () => {
      const refusal = errorOf('REGIONHAT', { codeString: '!a^b!:2,0' });

      expect(refusal).toContain('word definitions ("!a^b!" is one character for each of its letters) cannot have internal coordinates');
      // the name was never made, so a word that writes it has nothing to be refused by
      expect(errorOf('REGIONHATWORD', { codeString: 'REGIONHAT/B313' })).toBe('');
    });

    it('refuses a position reached through a name whose one letter is a head marker sign', () => {
      // note: the sign is a letter of the text, so the name is resolved and its position found
      expect(define('REGIONHATLETTER', { codeString: '!^!:2,0' }).errors).toEqual([]);

      expect(errorOf('REGIONHATLETTERWORD', { codeString: 'REGIONHATLETTER/B313' }))
        .toContain('word definitions (containing /) cannot have internal coordinates');
    });

    it('names the text when patching a position onto a name for several letters', () => {
      define('REGIONPATCHED', { codeString: '!Karl!' });

      expect(() => BlissSVGBuilder.patchDefinition('REGIONPATCHED', { codeString: '!Karl!:2,0' }))
        .toThrow('word definitions ("!Karl!" is one character for each of its letters) cannot have internal coordinates');
    });

    it('refuses a word indicator written after a text', () => {
      expect(errorOf('REGIONMARKED', { codeString: 'B513/!a!;;B86' })).toContain('word-level indicator');
    });
  });

  describe('when a code string holds a caption block', () => {
    it('accepts a time in a block of a word', () => {
      expect(define('REGIONTIMED', { codeString: 'B513/B10{12:30}' }).errors).toEqual([]);
    });

    it.each([
      ['glyph', 'B291{a/b}'],
      ['shape', 'C8;E{a/b}'],
    ])('accepts a slash in a block of a %s', (type, codeString) => {
      expect(define('REGIONTYPED', { type, codeString }).errors).toEqual([]);
    });

    it('refuses a glyph whose code before the block is a word', () => {
      expect(errorOf('REGIONWORD', { type: 'glyph', codeString: 'B313{a}/B291' })).toContain('multi-character word');
    });

    it('refuses a glyph that bakes in an indicator written before a block', () => {
      expect(errorOf('REGIONBAKED', { type: 'glyph', codeString: 'B291;B86{a}' })).toContain('cannot bake in an indicator');
    });

    it('refuses a cycle through a name written before a block', () => {
      define('REGIONLOOPA', { codeString: 'REGIONLOOPB{a}' });

      expect(errorOf('REGIONLOOPB', { codeString: 'REGIONLOOPA' })).toContain('circular reference');
    });
  });

  describe('when a typed glyph holds a text', () => {
    it('judges the text as written, so a slash in it makes a word', () => {
      expect(errorOf('REGIONGLYPHTEXT', { type: 'glyph', codeString: '!a/b!' })).toContain('multi-character word');
    });
  });

  describe('when a definition is patched', () => {
    it('accepts a time in a text of a bare alias', () => {
      define('REGIONPATCHED', { codeString: 'B313' });

      BlissSVGBuilder.patchDefinition('REGIONPATCHED', { codeString: 'B513/!12:30!/SP/B313' });

      expect(BlissSVGBuilder.getDefinition('REGIONPATCHED').codeString).toBe('B513/!12:30!//B313');
    });

    it('accepts a slash in a block of a glyph', () => {
      define('REGIONPATCHEDGLYPH', { type: 'glyph', codeString: 'B291' });

      BlissSVGBuilder.patchDefinition('REGIONPATCHEDGLYPH', { codeString: 'B291{a/b}' });

      expect(BlissSVGBuilder.getDefinition('REGIONPATCHEDGLYPH').codeString).toBe('B291{a/b}');
    });

    it('refuses a position written on a text inside a word', () => {
      define('REGIONPATCHEDWORD', { codeString: 'B313' });

      expect(() => BlissSVGBuilder.patchDefinition('REGIONPATCHEDWORD', { codeString: '!Karl!:2,0/B313' }))
        .toThrow('cannot have internal coordinates');
    });
  });
});
