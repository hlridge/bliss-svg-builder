import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that the spacing a character keeps follows its parts after the API
 * edits them, as the written form of the result is spaced: taking a second
 * base part away gives a letter, a digit or a punctuation mark its spacing
 * back, an indicator inserted before a part you positioned takes it away, and
 * a character whose leading part is replaced, removed or put there is spaced
 * by the part that leads it now; every save reloads to the same drawing.
 *
 * Covers:
 * - A second base part removed, or replaced by an indicator, on a digit (on
 *   either side of a pair), a letter and a full stop; the word space before
 *   the full stop keeps the width it was read with, and the save names it.
 * - An indicator inserted before a positioned digit, letter or full stop,
 *   which is drawn where it stands, an ordinary part of a character composed
 *   on the fly, on either side of a pair.
 * - The letter a handle reports after `addPart` of a shape and of an
 *   indicator.
 * - The part that leads a character replaced (`replacePart`, `replace` on
 *   the part), put there (`insertPart`, `addPart` on an empty builder) or
 *   left there by a removal (`removePart`, `remove`, `detach`): a letter, a
 *   digit and a Bliss character each way, a letter replaced by another
 *   kerned as the new one, a character emptied of its letter, and the word
 *   space before a full stop put there or taken away, which keeps the width
 *   it was read with and is named by the save.
 * - A word space decided after such an edit (`insertGroup` before the edited
 *   word), read from the part that leads the character now; a glyph of your
 *   own with a kerning table of its own, put first by a part call; and one
 *   drawn by its own outline, after which a letter stands as after a letter.
 *
 * Does NOT cover:
 * - The same characters written directly or named by a definition, see
 *   `BlissSVGBuilder.decorated-character-layout.test.js` and
 *   `BlissSVGBuilder.named-character-layout.test.js`.
 * - The same edits with the letters of a text, see
 *   `ElementHandle.text-letters.test.js`.
 * - A hand-written object glyph with no code of its own, which is not read
 *   by its parts (backlog).
 */

// Gap in grid units between a word's first two characters, read from the
// laid-out snapshot, so it measures spacing rather than ink.
const gapAfterFirstIn = (builder) => {
  const [first, second] = builder.groups[0].children;
  return second.x - (first.x + first.width);
};

// A glyph of a letter that kerns by a table of its own, unlike the letter,
// and a glyph drawn by its own outline, which stands among letters as one.
const FIXTURES = {
  EDITKERNED: { type: 'glyph', codeString: 'XA', kerningRules: { V: -2 } },
  EDITOUTLINED: { type: 'externalGlyph', getPath: (x, y) => `M${x},${y}h2v8h-2z`, width: 2, char: 'τ' },
};

beforeAll(() => {
  expect(BlissSVGBuilder.define(FIXTURES).errors).toEqual([]);
});

afterAll(() => {
  for (const code of Object.keys(FIXTURES)) BlissSVGBuilder.removeDefinition(code);
});

const reloadsOfBothSaves = (builder) => [
  new BlissSVGBuilder(builder.toString()).svgCode,
  new BlissSVGBuilder(builder.toJSON()).svgCode,
];

describe('BlissSVGBuilder edited character layout', () => {
  describe('when the API takes a second base part away', () => {
    it.each([
      ['remove takes the shape off the first digit', 'B9;B303/B10', (b) => b.glyph(0).part(1).remove(), 'B9/B10', 1],
      ['remove takes the shape off the second digit', 'B9/B10;B303', (b) => b.glyph(1).part(1).remove(), 'B9/B10', 1],
      ['replacePart makes the second base part of a digit an indicator', 'B9;B303/B10', (b) => b.glyph(0).replacePart(1, 'B86'), 'B9;B86/B10', 1],
      ['remove takes the shape off a letter', 'Xa;C8/Xb', (b) => b.glyph(0).part(1).remove(), '!ab!', 272 / 356],
    ])('gives the spacing back after %s, and both saves reload as drawn', (_label, input, edit, saved, gap) => {
      // pins the character carrying its base code's spacing while a second
      // base part turns it off, so the layout can turn it on again; dropped
      // when read, the edited character stays apart while its save reloads
      // spaced (2026-10 hand mutants)
      const builder = new BlissSVGBuilder(input);
      expect(gapAfterFirstIn(builder)).toBeCloseTo(2, 6);
      edit(builder);
      expect(gapAfterFirstIn(builder)).toBeCloseTo(gap, 6);
      expect(builder.toString()).toBe(saved);
      expect(reloadsOfBothSaves(builder)).toEqual([builder.svgCode, builder.svgCode]);
    });

    it('keeps the ordinary word space read before a full stop fused with a shape once the shape is removed, and the save names it', () => {
      // note: a word space is decided when it is read, and an edit to the next
      // word keeps it, so the full stop pulls in no space it did not pull in
      // when read; the save writes that space out
      const builder = new BlissSVGBuilder('B291//B4;C8');
      expect(builder.groups[1].x).toBe(16);
      builder.group(1).glyph(0).part(1).remove();
      expect(builder.groups[1].x).toBe(16);
      expect(builder.toString()).toBe('B291/TSP/B4');
      expect(reloadsOfBothSaves(builder)).toEqual([builder.svgCode, builder.svgCode]);
    });
  });

  describe('when the API inserts an indicator before a part you positioned', () => {
    it.each([
      ['the first digit', 'B9:0,0/B10', (b) => b.glyph(0).insertPart(0, 'B86'), 'B86;B9:0,0/B10'],
      ['the second digit', 'B9/B10:0,0', (b) => b.glyph(1).insertPart(0, 'B86'), 'B9/B86;B10:0,0'],
      ['the first letter', 'Xa:0,0/Xb', (b) => b.glyph(0).insertPart(0, 'B86'), 'B86;!a!:0,0/!b!'],
    ])('spaces %s as a Bliss character, as its written form is spaced, and both saves reload as drawn', (_label, input, edit, saved) => {
      // control: written first, the indicator is drawn where it stands, an
      // ordinary part of a character composed on the fly, on the API route as
      // in the written form; pins the base parts counted in the layout's
      // order, not by the indicator flag alone (2026-10 hand mutants)
      const builder = new BlissSVGBuilder(input);
      edit(builder);
      expect(gapAfterFirstIn(builder)).toBeCloseTo(2, 6);
      expect(builder.toString()).toBe(saved);
      expect(reloadsOfBothSaves(builder)).toEqual([builder.svgCode, builder.svgCode]);
    });

    it('keeps the tighter word space read before the full stop, and the save names it', () => {
      const builder = new BlissSVGBuilder('B291//B4:0,0');
      builder.group(1).glyph(0).insertPart(0, 'B86');
      expect(builder.groups[1].x).toBe(12);
      expect(builder.toString()).toBe('B291/QSP/B86;B4:0,0');
      expect(reloadsOfBothSaves(builder)).toEqual([builder.svgCode, builder.svgCode]);
    });
  });

  describe('when the API changes the part that leads a character', () => {
    it.each([
      ['replacePart puts a Bliss character where a digit led', 'B9/B10', (b) => b.glyph(0).replacePart(0, 'B303'), 'B303/B10', 2],
      ['replacePart puts a digit where a Bliss character led', 'B303/B10', (b) => b.glyph(0).replacePart(0, 'B9'), 'B9/B10', 1],
      ['replacePart puts a Bliss character where a letter led', 'Xa/Xb', (b) => b.glyph(0).replacePart(0, 'B313'), 'B313/!b!', 2],
      ['replacePart puts a letter where a Bliss character led', 'B313/Xb', (b) => b.glyph(0).replacePart(0, 'Xa'), '!ab!', 272 / 356],
      ['replace on the part puts a Bliss character where a letter led', 'Xa/Xb', (b) => b.glyph(0).part(0).replace('B313'), 'B313/!b!', 2],
      ['replace on the part puts a letter where a Bliss character led', 'B313/Xb', (b) => b.glyph(0).part(0).replace('Xa'), '!ab!', 272 / 356],
      ['insertPart puts a letter before an indicator', 'B86/Xb', (b) => b.glyph(0).insertPart(0, 'Xa'), '!a!;B86/!b!', 272 / 356],
      ['removePart takes a shape from before a letter', 'C8;Xa/Xb', (b) => b.glyph(0).removePart(0), '!ab!', 272 / 356],
      ['remove takes a shape from before a letter', 'C8;Xa/Xb', (b) => b.glyph(0).part(0).remove(), '!ab!', 272 / 356],
      ['detach takes a shape from before a letter', 'C8;Xa/Xb', (b) => b.glyph(0).part(0).detach(), '!ab!', 272 / 356],
      ['removePart takes a shape from before a digit', 'B303;B9/B10', (b) => b.glyph(0).removePart(0), 'B9/B10', 1],
    ])('spaces the character by the part that leads it after %s, and both saves reload as drawn', (_label, input, edit, saved, gap) => {
      // regression: the spacing data stayed as the character was first read,
      // so the edited character drew apart from its own save (2026-12)
      const builder = new BlissSVGBuilder(input);
      edit(builder);
      expect(gapAfterFirstIn(builder)).toBeCloseTo(gap, 6);
      expect(builder.toString()).toBe(saved);
      expect(builder.svgCode).toBe(new BlissSVGBuilder(saved).svgCode);
      expect(reloadsOfBothSaves(builder)).toEqual([builder.svgCode, builder.svgCode]);
    });

    it('kerns a letter put where another letter led as the new letter', () => {
      const builder = new BlissSVGBuilder('XAV');
      builder.glyph(0).replacePart(0, 'XT');
      expect(builder.glyph(0).char).toBe('T');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('XTV').svgCode);
    });

    it('reports no letter on a character emptied of its letter, and spaces what is put there as itself', () => {
      const builder = new BlissSVGBuilder('XTAV');
      builder.glyph(1).part(0).detach();
      expect([builder.glyph(1).char, builder.glyph(1).isExternalGlyph]).toEqual(['', false]);
      builder.glyph(1).addPart('B313');
      expect(builder.toString()).toBe('!T!/B313/!V!');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('XT/B313/XV').svgCode);
    });

    it('spaces a letter that addPart puts first in an empty builder as the letter', () => {
      const builder = new BlissSVGBuilder('');
      builder.addPart('Xa').addGlyph('Xb');
      expect(builder.toString()).toBe('!ab!');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('Xab').svgCode);
    });

    it('kerns a glyph of your own that a part call puts first by its own table', () => {
      // pins the layout read by the name the part was written with: read by
      // the code it draws, the glyph kerned as the bare letter (2026-12 hand
      // mutant)
      const builder = new BlissSVGBuilder('B313/XV');
      builder.glyph(0).replacePart(0, 'EDITKERNED');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('EDITKERNED/XV').svgCode);
      expect(builder.svgCode).not.toBe(new BlissSVGBuilder('XAV').svgCode);
    });

    it('spaces the letter after a glyph drawn by its own outline, put where a letter led, as after a letter', () => {
      // pins the outlined-glyph flag read again with the part: left out, the
      // next letter stood a character gap away, at 14 (2026-12 hand mutant)
      const builder = new BlissSVGBuilder('B313/Xa/Xb');
      builder.glyph(1).replacePart(0, 'EDITOUTLINED');
      expect([builder.glyph(1).char, builder.glyph(1).isExternalGlyph]).toEqual(['τ', true]);
      expect(builder.groups[0].children[2].x).toBeCloseTo(12 + 272 / 356, 6);
      expect(builder.toString()).toBe('B313/EDITOUTLINED/!b!');
      expect(builder.svgCode).toBe(new BlissSVGBuilder('B313/EDITOUTLINED/Xb').svgCode);
    });

    it.each([
      ['a full stop put where a character led pulls in', 'B291', 'B4', 'B313//B4'],
      ['a character put where a full stop led leaves', 'B4', 'B291', 'B313//B291'],
    ])('decides a word space inserted afterwards by the part that leads now: %s the space', (_label, input, lead, written) => {
      // pins the word-space flag read again with the part: kept or left out
      // as the character was first read, the space before it was the other
      // one (2026-12 hand mutants)
      const builder = new BlissSVGBuilder(input);
      builder.glyph(0).replacePart(0, lead);
      builder.insertGroup(0, 'B313');
      expect(builder.toString()).toBe(written);
      expect(builder.svgCode).toBe(new BlissSVGBuilder(written).svgCode);
    });

    // gate: backlog, "A character put together by part calls keeps the
    // indicator flag of the code that led it". Acceptance: `B86` with
    // `insertPart(0, 'B4')` is drawn as `B4;B86` is.
    it.todo('places a narrow character put before a lone indicator as its written form places it');

    it('keeps the word space read before a character a full stop replaces, and the save names it', () => {
      // note: a word space is decided when it is read, so the full stop put
      // there pulls in no space; the save writes the space it stands after
      const builder = new BlissSVGBuilder('B291//B291');
      builder.group(1).glyph(0).replacePart(0, 'B4');
      expect(builder.groups[1].x).toBe(16);
      expect(builder.toString()).toBe('B291/TSP/B4');
      expect(reloadsOfBothSaves(builder)).toEqual([builder.svgCode, builder.svgCode]);
    });

    it('keeps the tighter word space read before a full stop a character replaces, and the save names it', () => {
      const builder = new BlissSVGBuilder('B291//B4');
      builder.group(1).glyph(0).replacePart(0, 'B291');
      expect(builder.groups[1].x).toBe(12);
      expect(builder.toString()).toBe('B291/QSP/B291');
      expect(reloadsOfBothSaves(builder)).toEqual([builder.svgCode, builder.svgCode]);
    });
  });

  describe('when the API adds a part to a letter', () => {
    it('reports no letter once a shape makes it another character', () => {
      // pins the handle reporting the letter the layout spaces by, not the
      // one stored on the character, which the shape leaves in place
      const builder = new BlissSVGBuilder('Xa/Xb');
      builder.glyph(0).addPart('C8');
      expect(builder.glyph(0).char).toBe('');
      expect(builder.glyph(0).isExternalGlyph).toBe(false);
    });

    it('reports the letter it still is with an indicator', () => {
      const builder = new BlissSVGBuilder('Xa/Xb');
      builder.glyph(0).addPart('B86');
      expect(builder.glyph(0).char).toBe('a');
      expect(builder.glyph(0).isExternalGlyph).toBe(true);
    });
  });
});
