import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins that a default save keeps the gap a custom definition's own kerning
 * table makes: the save spells the definition out in built-in codes, which
 * bring another table or none, so it writes the difference as a kerning
 * marker before the next character.
 *
 * Covers:
 * - The marker in both default saves (the string's `RK:`, the object's
 *   `relativeKerning`), and both reloading to the picture the builder shows:
 *   a Bliss character and a letter, under a bare name, holding a part, placed
 *   or fused in its definition, put in by the API, read back from its own
 *   object save, with a spacing option, with a table that names a custom
 *   code, with an empty table that sets a letter's rules aside.
 * - The amount: the own rule alone, the own rule less the rule the built-in
 *   code holds, what a rule adds for a character wider than its base, and
 *   the marker fitted to the last digit where the plain one lands beside it.
 * - A marker already written: the gap is added to an `RK:`, a sum of nothing
 *   writes no marker, and an `AK:` stands as written.
 * - The object save of a character it writes without a code: the table of
 *   the built-in code that leads it, never the definition's; written also
 *   where a hand-made object gave the character no table, so that the save
 *   stays the same over any number of trips.
 * - Where nothing is written: a `preserve` save, a pair the own table has no
 *   rule for, a letter beside a Bliss character, the next word, built-in
 *   codes alone, two letters a font places in its run, a builder merged into
 *   another.
 *
 * Does NOT cover:
 * - How a pair is kerned in the layout, see `BlissSVGBuilder.spacing.test.js`
 *   and `BlissSVGBuilder.text-letter-definitions.test.js` (a typed glyph of a
 *   letter).
 * - The kerning markers as written input, see `BlissParser.kerning.test.js`.
 * - A `preserve` save that spells a name out (a definition changed after the
 *   build): not built, see the backlog.
 */

const DEFINITIONS = {
  KTSBLISS: { type: 'glyph', codeString: 'B313', kerningRules: { B291: -2 } },
  KTSNAME: { codeString: 'KTSBLISS' },
  KTSPLACED: { type: 'glyph', codeString: 'B313:1,0', kerningRules: { B291: -2 } },
  KTSFUSED: { type: 'glyph', codeString: 'B313;B291:3,0', kerningRules: { B291: -2 } },
  KTSFINE: { type: 'glyph', codeString: 'B313', kerningRules: { B291: -1.3 } },
  KTSNEXT: { type: 'glyph', codeString: 'B291' },
  KTSBYNAME: { type: 'glyph', codeString: 'B313', kerningRules: { KTSNEXT: -2 } },
  KTSDIGIT: { type: 'glyph', codeString: 'B9', kerningRules: { B10: -3 } },
  KTSPLACEDDIGIT: { type: 'glyph', codeString: 'B9:1,0', kerningRules: { B10: -3 } },
  KTSNARROW: { type: 'glyph', codeString: 'B9', kerningRules: { B291: -3 } },
  KTSLETTER: { type: 'glyph', codeString: '!A!', kerningRules: { V: -2 } },
  KTSLETTERNAME: { codeString: 'KTSLETTER' },
  KTSNORULES: { type: 'glyph', codeString: '!A!', kerningRules: {} },
  KTSLETTERFORBLISS: { type: 'glyph', codeString: '!A!', kerningRules: { B313: -2 } },
  KTSFONTLETTER: { type: 'glyph', codeString: '!λ!', kerningRules: { μ: -2 } },
};

// Two digits as an app writes them by hand: parts only, no code and no
// layout data on the character, so the builder kerns them by no table.
const HAND_MADE_DIGITS = { groups: [{ glyphs: [
  { parts: [{ codeName: 'B9' }] },
  { parts: [{ codeName: 'B10' }] },
] }] };

const build = (input) => new BlissSVGBuilder(input);
const edited = (input, edit) => {
  const builder = build(input);
  edit(builder);
  return builder;
};
const glyphsOf = (builder, options) => builder.toJSON(options).groups[0].glyphs;
const markersOf = (builder, options) => glyphsOf(builder, options).map((glyph) => glyph.options?.relativeKerning);

// The picture of each default save read back, beside the builder's own.
const expectSavesToRedraw = (builder) => {
  expect(build(builder.toString()).svgCode).toBe(builder.svgCode);
  expect(build(builder.toJSON()).svgCode).toBe(builder.svgCode);
  expect(build(builder.toJSON()).toString()).toBe(builder.toString());
};

describe('BlissSVGBuilder kerning table save', () => {
  beforeAll(() => {
    expect(BlissSVGBuilder.define(DEFINITIONS).errors).toEqual([]);
  });

  afterAll(() => {
    for (const code of Object.keys(DEFINITIONS)) BlissSVGBuilder.removeDefinition(code);
  });

  describe('when a typed glyph kerns by a table of its own', () => {
    it('writes the gap its rule makes before the next character, in the string and in the object', () => {
      const builder = build('KTSBLISS/B291');

      expect(builder.toString()).toBe('B313/RK:-2/B291');
      expect(markersOf(builder)).toEqual([undefined, -2]);
      expectSavesToRedraw(builder);
    });

    it('writes how much further a letter stands than the letter itself would put it', () => {
      const builder = build('KTSLETTER/!V!');

      // note: a letter's rule is how much nearer the next letter stands, so
      // the own rule of -2 over the 152/356 the letter A holds for V is room
      expect(builder.toString()).toBe('!A!/RK:2.4269662921348316/!V!');
      expect(markersOf(builder)).toEqual([undefined, 2 + 152 / 356]);
      expectSavesToRedraw(builder);
    });

    it.each([
      ['a bare name for it', () => build('KTSNAME/B291'), 'B313/RK:-2/B291'],
      ['the glyph holding a part', () => build('KTSBLISS;B86/B291'), 'B313;B86/RK:-2/B291'],
      ['a definition that places its code', () => build('KTSPLACED/B291'), 'B313:1,0/RK:-2/B291'],
      ['a definition of two base parts', () => build('KTSFUSED/B291'), 'B313;B291:3,0/RK:-2/B291'],
      ['the glyph put in by insertGlyph()', () => edited('B291', (builder) => builder.group(0).insertGlyph(0, 'KTSBLISS')), 'B313/RK:-2/B291'],
      ['the glyph put first by replacePart()', () => edited('B303/B291', (builder) => builder.glyph(0).replacePart(0, 'KTSBLISS')), 'B313/RK:-2/B291'],
      ['a next character with a part', () => build('KTSBLISS/B291;B86'), 'B313/RK:-2/B291;B86'],
      ['a table that names a custom code', () => build('KTSBYNAME/KTSNEXT'), 'B313/RK:-2/B291'],
      ['a wider character space', () => build('[char-space=3.3]||KTSBLISS/B291'), '[char-space=3.3]||B313/RK:-2/B291'],
      ['two such pairs in one word', () => build('KTSBLISS/B291/KTSBLISS/B291'), 'B313/RK:-2/B291/B313/RK:-2/B291'],
      ['a bare name for the letter glyph', () => build('KTSLETTERNAME/!V!'), '!A!/RK:2.4269662921348316/!V!'],
      ['the letter glyph holding a part', () => build('KTSLETTER;B86/!V!'), '!A!;B86/RK:2.4269662921348316/!V!'],
      ['a letter space', () => build('[letter-space=1]||KTSLETTER/!V!'), '[letter-space=1]||!A!/RK:2.4269662921348316/!V!'],
      ['a letter the own table does not name', () => build('KTSLETTER/!T!'), '!A!/RK:0.42696629213483145/!T!'],
      ['an empty table that sets the rules of the letter aside', () => build('KTSNORULES/!V!'), '!A!/RK:0.42696629213483145/!V!'],
    ])('redraws from both default saves: %s', (_, made, written) => {
      const builder = made();

      expect(builder.toString()).toBe(written);
      expectSavesToRedraw(builder);
    });

    it('writes the rule as the definition wrote it where that redraws, not a difference of two steps', () => {
      const builder = build('KTSFINE/B291');

      // pins the plain marker tried first: the step read back less the step
      // drawn is -1.3000000000000007, which redraws the same and reads worse
      expect(builder.toString()).toBe('B313/RK:-1.3/B291');
      expectSavesToRedraw(builder);
    });

    it('writes the gap for a table an object wrote on a character with no code, as an older save did', () => {
      const builder = build({ groups: [{ glyphs: [
        { parts: [{ codeName: 'B313', x: 1, y: 0 }], kerningRules: { B291: -2 } },
        { parts: [{ codeName: 'B291' }], codeName: 'B291' },
      ] }] });

      expect(builder.glyph(0).advanceX).toBe(build('B313:1,0/B291').glyph(0).advanceX - 2);
      expect(builder.toString()).toBe('B313:1,0/RK:-2/B291');
      expectSavesToRedraw(builder);
    });

    it('writes the own rule less the rule the built-in code holds for the pair', () => {
      const builder = build('KTSDIGIT/B10');

      expect(builder.glyph(0).advanceX).toBe(build('B9/B10').glyph(0).advanceX - 2);
      expect(builder.toString()).toBe('B9/RK:-2/B10');
      expectSavesToRedraw(builder);
    });

    it('writes what the rule adds for a character wider than its base: a rule reaches from the whole width', () => {
      const builder = build('KTSNARROW;B86;B86;B86/B291');
      const { width, baseWidth } = builder.glyph(0);

      expect(width).toBeGreaterThan(baseWidth);
      expect(markersOf(builder)).toEqual([undefined, width - baseWidth - 3]);
      expectSavesToRedraw(builder);
    });

    it('writes the marker that redraws to the last digit where the difference of the two rules lands beside it', () => {
      const builder = build('[letter-space=0.3]||KTSNORULES/!W!/B291');

      // pins the marker fitted to the step it has to reach: the letter A
      // holds 76/356 for W, and that added to the step read back is one last
      // digit off the step the builder drew, which the coordinates of the
      // B291 after it would show
      expect(76 / 356).toBe(0.21348314606741572);
      expect(builder.toString()).toBe('[letter-space=0.3]||!A!/RK:0.21348314606741514/!W!/B291');
      expectSavesToRedraw(builder);
    });

    it('reads its own object save back to the same string and the same object', () => {
      const builder = build('KTSBLISS/B291/KTSLETTER/!V!');
      const reloaded = build(builder.toJSON());

      expect(reloaded.toString()).toBe('B313/RK:-2/B291/!A!/RK:2.4269662921348316/!V!');
      expect(reloaded.toJSON()).toEqual(builder.toJSON());
    });
  });

  describe('when the next character already holds a kerning marker', () => {
    it('adds the gap to a relative marker', () => {
      const builder = build('KTSBLISS/RK:0.5/B291');

      expect(builder.toString()).toBe('B313/RK:-1.5/B291');
      expectSavesToRedraw(builder);
    });

    it('writes no marker where the two come to nothing', () => {
      const builder = build('KTSBLISS/RK:2/B291');

      expect(builder.toString()).toBe('B313/B291');
      expect(glyphsOf(builder)[1]).toEqual({ parts: [{ codeName: 'B291' }], codeName: 'B291' });
      expectSavesToRedraw(builder);
    });

    it('leaves a marker of nothing as written where the two tables say the same of the pair', () => {
      const builder = build('KTSBLISS/RK:0/B313');

      expect(builder.toString()).toBe('B313/RK:0/B313');
      expect(glyphsOf(builder)[1].options).toEqual({ relativeKerning: 0 });
    });

    it('leaves an absolute marker as written: it sets the gap whatever the table says', () => {
      const builder = build('KTSBLISS/AK:3/B291');

      expect(builder.toString()).toBe('B313/AK:3/B291');
      expect(glyphsOf(builder)[1].options).toEqual({ absoluteKerning: 3 });
      expectSavesToRedraw(builder);
    });
  });

  describe('when the object save writes the character without a code', () => {
    it('writes no table where the built-in code that leads it has none', () => {
      const builder = build('KTSPLACED/B291');

      expect(glyphsOf(builder)).toEqual([
        { parts: [{ codeName: 'B313', x: 1, y: 0 }] },
        { parts: [{ codeName: 'B291' }], codeName: 'B291', options: { relativeKerning: -2 } },
      ]);
    });

    it('writes the table of the built-in code that leads it, not the one the definition sets', () => {
      const builder = build('KTSPLACEDDIGIT/B10');
      const [digit, next] = glyphsOf(builder);

      expect(digit.kerningRules).toEqual(BlissSVGBuilder.getDefinition('B9').kerningRules);
      expect(digit.kerningRules.B10).not.toBe(-3);
      expect(next.options).toEqual({ relativeKerning: -2 });
      expectSavesToRedraw(builder);
    });

    it('hands out a table of its own: changing it leaves the built-in code as it was', () => {
      const [digit] = glyphsOf(build('KTSPLACEDDIGIT/B10'));
      digit.kerningRules.B10 = 99;

      expect(BlissSVGBuilder.getDefinition('B9').kerningRules.B10).not.toBe(99);
      expect(glyphsOf(build('KTSPLACEDDIGIT/B10'))[0].kerningRules.B10).not.toBe(99);
    });

    it('writes that table where an object gave the character none, so the gap beside it redraws', () => {
      const builder = build(HAND_MADE_DIGITS);
      const [digit, next] = glyphsOf(builder);

      expect(builder.toString()).toBe('B9/RK:1/B10');
      expect(digit.kerningRules).toEqual(BlissSVGBuilder.getDefinition('B9').kerningRules);
      expect(next.options).toEqual({ relativeKerning: 1 });
      expectSavesToRedraw(builder);
    });

    it('writes the same object again from its own save, trip after trip', () => {
      const builder = build(HAND_MADE_DIGITS);
      const twice = build(build(builder.toJSON()).toJSON());

      // regression: each trip added the gap once more (7.5 wide, then 8.5, 9.5)
      expect(twice.toJSON()).toEqual(builder.toJSON());
      expect(twice.svgCode).toBe(builder.svgCode);
    });

    it('writes no table on a hand-made character whose code brings none', () => {
      const builder = build({ groups: [{ glyphs: [
        { parts: [{ codeName: 'B313' }] },
        { parts: [{ codeName: 'B291' }] },
      ] }] });

      expect(glyphsOf(builder)).toEqual([
        { parts: [{ codeName: 'B313' }] },
        { parts: [{ codeName: 'B291' }] },
      ]);
    });
  });

  describe('when the save has no gap to write', () => {
    afterEach(() => {
      BlissSVGBuilder.setTextDrawer(null);
    });

    it.each([
      ['a pair the own table has no rule for', 'KTSBLISS/B313', 'B313/B313'],
      ['a letter glyph beside a Bliss character', 'KTSLETTER/B313', '!A!/B313'],
      ['a Bliss glyph beside a letter', 'KTSBLISS/!V!', 'B313/!V!'],
      ['the next character in another word', 'KTSBLISS//B291', 'B313//B291'],
      ['built-in codes alone', 'B9/B10', 'B9/B10'],
      ['a built-in code placed in its character', 'B9:1,0/B10', 'B9:1,0/B10'],
      ['a custom code after a built-in one', 'B313/KTSNEXT', 'B313/B291'],
    ])('writes no marker for %s', (_, input, written) => {
      const builder = build(input);

      expect(builder.toString()).toBe(written);
      expect(JSON.stringify(builder.toJSON())).not.toContain('relativeKerning');
      expectSavesToRedraw(builder);
    });

    it('kerns no Bliss character by the table of the letter before it, so there is no gap to write', () => {
      const builder = build('KTSLETTERFORBLISS/B313');

      expect(builder.svgCode).toBe(build('!A!/B313').svgCode);
      expect(builder.toString()).toBe('!A!/B313');
      expectSavesToRedraw(builder);
    });

    it('writes no marker in a preserve save, which keeps the name and its table with it', () => {
      const builder = build('KTSBLISS/B291/KTSLETTER/!V!');

      expect(builder.toString({ preserve: true })).toBe('KTSBLISS/B291/KTSLETTER/!V!');
      expect(markersOf(builder, { preserve: true })).toEqual([undefined, undefined, undefined, undefined]);
      expect(build(builder.toString({ preserve: true })).svgCode).toBe(builder.svgCode);
      expect(build(builder.toJSON({ preserve: true })).svgCode).toBe(builder.svgCode);
    });

    it('writes no marker between two letters a font places in its run, where no table is asked', () => {
      // a font that gives each letter a room of 2 and kerns this pair by half
      BlissSVGBuilder.setTextDrawer((text) => ({
        path: [...text].map((_, index) => `M${index * 2},0h1v-4h-1z`).join(''),
        advance: [...text].length * 2 - (text.includes('λμ') ? 0.5 : 0),
      }));
      const builder = build('KTSFONTLETTER/!μ!');

      expect(builder.glyph(1).measure().x - builder.glyph(0).measure().x).toBe(1.5);
      expect(builder.toString()).toBe('!λμ!');
      expect(markersOf(builder)).toEqual([undefined, undefined]);
      expectSavesToRedraw(builder);
    });

    it('answers nothing for the first character of a word, which has none before it', () => {
      const [first] = build('KTSBLISS/B291').composition.children[0].children;

      expect(first.kerningOver({})).toBeNull();
    });

    it('leaves a builder merged into another kerned by the table alone', () => {
      const merged = build('B303').merge(build('KTSBLISS/B291'));
      const [, pair] = merged.elements.children.filter((group) => !group.isSpaceGroup);

      expect(pair.children[1].x - pair.children[0].x).toBe(build('KTSBLISS/B291').glyph(0).advanceX);
    });
  });
});
