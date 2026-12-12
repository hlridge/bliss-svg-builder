import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { alphabetData } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins the option `letter-space`: how much wider or narrower than the font's
 * own spacing the letters of a word stand, for the whole document, and the
 * older name `external-glyph-space` read as it.
 *
 * Covers:
 * - The font's own spacing with nothing written, `default` and `0`.
 * - A number added in every letter gap, a negative one, on X letters and on
 *   an inline text alike.
 * - A value that is neither a number nor `default`, refused and reported.
 * - The option written below the document, refused as any document option.
 * - `external-glyph-space=N` read as `letter-space` N less both cuts, saved
 *   as `letter-space` only, by the string, the options argument and object
 *   input; a value the older name refuses kept and reported under that name.
 * - Both names written: `letter-space` wins, in either order, and a refused
 *   value of it wins all the same.
 * - The bracket and the options argument giving the same bytes.
 * - A caption keeping its fixed letter gap whatever is set.
 *
 * Does NOT cover:
 * - The rule the spacing is computed by, see
 *   `bliss-text-run.letter-space.test.js`.
 * - Kerning between letters, see `BlissSVGBuilder.letter-kerning.test.js`.
 * - A custom letter among built-in ones, see
 *   `BlissSVGBuilder.external-glyphs.test.js`.
 * - The option on a run the device's font or a text drawer draws (later
 *   work).
 */

// Both cuts: what a letter's box is narrower than its font width by, and so
// the room the font itself leaves between two letter boxes.
const BOTH_CUTS = 272 / 356;
const widthOf = (char) => alphabetData[`X${char}`].width;

// The room between the boxes of neighbouring characters of the first word.
const gaps = (input, options) => {
  const chars = new BlissSVGBuilder(input, options).groups[0].children;
  return chars.slice(1).map((char, i) => char.x - (chars[i].x + chars[i].width));
};
const svgOf = (input, options) => new BlissSVGBuilder(input, options).svgCode;
const warningsOf = (input, options) => new BlissSVGBuilder(input, options).warnings;
const captionOf = (input) => /<g class="bliss-captions"[\s\S]*$/.exec(svgOf(input))[0];

describe('BlissSVGBuilder letter space', () => {
  describe('when no letter spacing is written', () => {
    it('stands the letters of XKarl at the font\'s own spacing', () => {
      // K, a, r and l hold no kerning rule for the letter each is followed by.
      expect(gaps('XKarl')).toEqual([BOTH_CUTS, BOTH_CUTS, BOTH_CUTS].map((gap) => expect.closeTo(gap, 10)));
    });

    it('starts a letter the full font width of the letter before it on', () => {
      const [first, second] = new BlissSVGBuilder('XHH').groups[0].children;
      // H is 1479 font units wide, 356 to a grid unit.
      expect(second.x - first.x).toBeCloseTo(1479 / 356, 10);
    });

    it.each(['default', '0'])('draws [letter-space=%s] as with nothing written, without a warning', (value) => {
      expect(svgOf(`[letter-space=${value}]||XKarl`)).toBe(svgOf('XKarl'));
      expect(warningsOf(`[letter-space=${value}]||XKarl`)).toEqual([]);
    });
  });

  describe('when a number is written', () => {
    it('adds it in every letter gap', () => {
      expect(gaps('[letter-space=0.5]||XKarl')).toEqual([0.5, 0.5, 0.5].map((n) => expect.closeTo(BOTH_CUTS + n, 10)));
    });

    it('narrows every letter gap by a negative number, without a warning', () => {
      expect(gaps('[letter-space=-0.2]||XKarl')[0]).toBeCloseTo(BOTH_CUTS - 0.2, 10);
      expect(warningsOf('[letter-space=-0.2]||XKarl')).toEqual([]);
    });

    it('takes the pair\'s kerning off the gap it made', () => {
      const rule = alphabetData.XT.kerningRules.a;
      expect(rule).toBeGreaterThan(0);
      expect(gaps('[letter-space=0.5]||XTa')[0]).toBeCloseTo(BOTH_CUTS + 0.5 - rule, 10);
    });

    it('leaves the gap between a letter and a Bliss character alone', () => {
      expect(gaps('[letter-space=3]||B313/XK/B313')).toEqual([2, 2]);
    });

    it('widens an inline text as it widens the same X letters', () => {
      const wide = new BlissSVGBuilder('[letter-space=0.5]||!Karl!').groups[0].width;
      const plain = new BlissSVGBuilder('!Karl!').groups[0].width;
      expect(wide - plain).toBeCloseTo(1.5, 10);
    });

    it('widens an X run with a letter that has no built-in shape, in every gap of it', () => {
      // pins the letter spacing reaching such a run, whose five letters are a
      // character each (it was one character, which a mutant of the 2026-12
      // hand check left the spacing out of)
      const widthOfRun = (input) => new BlissSVGBuilder(input).groups[0].width;
      expect(new BlissSVGBuilder('Xhαllo').groups[0].children).toHaveLength(5);
      expect(widthOfRun('[letter-space=0.5]||Xhαllo') - widthOfRun('Xhαllo')).toBeCloseTo(4 * 0.5, 10);
    });

    it('is named as an option to reduce where the picture grows past what a picture can carry', () => {
      // pins letter-space among the options that size the picture; killed the
      // mutant that left it out of them (2026-12 hand mutants)
      expect(warningsOf('[letter-space=1e308]||XKarl').map(({ code, source }) => ({ code, source })))
        .toEqual([{ code: 'OUT_OF_RANGE_COMPUTED_GEOMETRY', source: 'letter-space' }]);
    });

    it('keeps the number as written in the saved string and the saved object', () => {
      const builder = new BlissSVGBuilder('[letter-space=0.5]||XKarl');
      expect(builder.toString()).toBe('[letter-space=0.5]||!Karl!');
      expect(builder.toJSON().options).toEqual({ letterSpace: '0.5' });
    });
  });

  describe('when it is written through the options argument', () => {
    it.each([[0.5], [-0.2], ['default']])('draws { letterSpace: %s } as the bracket does', (value) => {
      expect(svgOf('XKarl', { letterSpace: value })).toBe(svgOf(`[letter-space=${value}]||XKarl`));
    });

    it('saves it as the bracket does', () => {
      expect(new BlissSVGBuilder('XKarl', { letterSpace: 0.5 }).toString()).toBe('[letter-space=0.5]||!Karl!');
    });
  });

  describe('when the value is neither a number nor default', () => {
    it('refuses a word, in the words a spacing is refused in', () => {
      expect(warningsOf('[letter-space=wide]||XKarl')).toEqual([{
        code: 'INVALID_OPTION_VALUE',
        message: '"letter-space" needs a number or "default" and "wide" is not one, so it was ignored: the spacing keeps the value it would have had without it.',
        source: 'letter-space=wide',
      }]);
    });

    it('draws the font\'s own spacing for a refused value', () => {
      expect(svgOf('[letter-space=wide]||XKarl')).toBe(svgOf('XKarl'));
    });

    it('refuses the key written without a value', () => {
      expect(warningsOf('[letter-space]||XKarl')).toEqual([{
        code: 'INVALID_OPTION_VALUE',
        message: '"letter-space" needs a number or "default" and was written without one, so it was ignored: the spacing keeps the value it would have had without it.',
        source: 'letter-space',
      }]);
    });

    it('refuses the keyword in another case, as every keyword is matched exactly', () => {
      expect(warningsOf('[letter-space=Default]||XKarl').map((warning) => warning.code)).toEqual(['INVALID_OPTION_VALUE']);
    });

    it('refuses a number no picture can carry', () => {
      expect(warningsOf('[letter-space=Infinity]||XKarl').map((warning) => warning.code)).toEqual(['OUT_OF_RANGE_OPTION_VALUE']);
      expect(svgOf('[letter-space=Infinity]||XKarl')).toBe(svgOf('XKarl'));
    });

    it('still asks a number of an option that has no keyword', () => {
      expect(warningsOf('[char-space=default]||XKarl')[0].message)
        .toBe('"char-space" needs a number and "default" is not one, so it was ignored: the spacing keeps the value it would have had without it.');
    });
  });

  describe('when it is written below the document', () => {
    it('refuses it on a character as a document option', () => {
      expect(warningsOf('[letter-space=1]XK/Xa').map((warning) => warning.code)).toEqual(['MISPLACED_GLOBAL_OPTION']);
      expect(svgOf('[letter-space=1]XK/Xa')).toBe(svgOf('XK/Xa'));
    });
  });

  describe('when the older name external-glyph-space is written', () => {
    it('reads its number as the room between the letter boxes', () => {
      expect(gaps('[external-glyph-space=1]||XKarl')).toEqual([1, 1, 1].map((gap) => expect.closeTo(gap, 10)));
    });

    it('draws what letter-space draws for the number less both cuts', () => {
      expect(svgOf('[external-glyph-space=1]||XKarl')).toBe(svgOf(`[letter-space=${1 - BOTH_CUTS}]||XKarl`));
    });

    it('saves letter-space only, with the number written in full', () => {
      const builder = new BlissSVGBuilder('[external-glyph-space=1]||XKarl');
      expect(builder.toString()).toBe('[letter-space=0.2359550561797753]||!Karl!');
      expect(builder.toJSON().options).toEqual({ letterSpace: '0.2359550561797753' });
      expect(builder.warnings).toEqual([]);
    });

    it('draws the same from its own saved string', () => {
      const builder = new BlissSVGBuilder('[external-glyph-space=1]||XKarl');
      expect(svgOf(builder.toString())).toBe(builder.svgCode);
    });

    it('reads the options argument the same way', () => {
      const builder = new BlissSVGBuilder('XKarl', { externalGlyphSpace: 1 });
      expect(builder.svgCode).toBe(svgOf('[external-glyph-space=1]||XKarl'));
      expect(builder.toString()).toBe('[letter-space=0.2359550561797753]||!Karl!');
    });

    it('reads object input the same way, keeping a number a number', () => {
      const saved = { ...new BlissSVGBuilder('XKarl').toJSON(), options: { externalGlyphSpace: 1 } };
      const builder = new BlissSVGBuilder(saved);
      expect(builder.svgCode).toBe(svgOf('[external-glyph-space=1]||XKarl'));
      expect(builder.toJSON().options).toEqual({ letterSpace: 1 - BOTH_CUTS });
    });

    it('reads it on an inline text too', () => {
      const wide = new BlissSVGBuilder('[external-glyph-space=1]||!Karl!').groups[0].width;
      const plain = new BlissSVGBuilder('!Karl!').groups[0].width;
      expect(wide - plain).toBeCloseTo(3 * (1 - BOTH_CUTS), 10);
    });

    it('keeps a value the older name refuses as written, reported under that name', () => {
      const builder = new BlissSVGBuilder('[external-glyph-space=-1]||XKarl');
      expect(builder.warnings.map(({ code, source }) => ({ code, source })))
        .toEqual([{ code: 'OUT_OF_RANGE_OPTION_VALUE', source: 'external-glyph-space=-1' }]);
      expect(builder.toString()).toBe('[external-glyph-space=-1]||!Karl!');
      expect(builder.svgCode).toBe(svgOf('XKarl'));
    });

    it('still refuses the older name below the document under that name', () => {
      expect(warningsOf('[external-glyph-space=1]XK/Xa').map(({ code, source }) => ({ code, source })))
        .toEqual([{ code: 'MISPLACED_GLOBAL_OPTION', source: 'external-glyph-space=1' }]);
    });
  });

  describe('when both names are written', () => {
    it.each([
      ['[external-glyph-space=2;letter-space=0.5]||XKarl'],
      ['[letter-space=0.5;external-glyph-space=2]||XKarl'],
    ])('draws and saves %s by letter-space', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.svgCode).toBe(svgOf('[letter-space=0.5]||XKarl'));
      expect(builder.toString()).toBe('[letter-space=0.5]||!Karl!');
    });

    it('reports the older name as the one ignored', () => {
      expect(warningsOf('[letter-space=0.5;external-glyph-space=2]||XKarl')).toEqual([{
        code: 'MULTIPLE_OPTION_SPELLINGS',
        message: '"external-glyph-space=2" is ignored: "external-glyph-space" is the older name of "letter-space", and where both are written "letter-space" wins.',
        source: 'external-glyph-space=2',
      }]);
    });

    it.each([
      ['[letter-space=abc;external-glyph-space=1]||XKarl'],
      ['[external-glyph-space=1;letter-space=abc]||XKarl'],
    ])('draws %s at the font\'s own spacing: a refused letter-space wins all the same', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.svgCode).toBe(svgOf('[letter-space=abc]||XKarl'));
      expect(builder.svgCode).not.toBe(svgOf('[external-glyph-space=1]||XKarl'));
      expect(builder.toString()).toBe('[letter-space=abc]||!Karl!');
      expect(builder.warnings.map(({ code, source }) => ({ code, source }))).toEqual([
        { code: 'INVALID_OPTION_VALUE', source: 'letter-space=abc' },
        { code: 'MULTIPLE_OPTION_SPELLINGS', source: 'external-glyph-space=1' },
      ]);
    });

    it('lets letter-space win in the options argument too', () => {
      expect(svgOf('XKarl', { letterSpace: 0.5, externalGlyphSpace: 2 })).toBe(svgOf('[letter-space=0.5]||XKarl'));
    });

    it('reports two spellings of the older name as two spellings of one name', () => {
      const builder = new BlissSVGBuilder('[external-glyph-space=1;externalGlyphSpace=2]||XKarl');
      expect(builder.warnings.map(({ code, source }) => ({ code, source })))
        .toEqual([{ code: 'MULTIPLE_OPTION_SPELLINGS', source: 'external-glyph-space=1' }]);
      expect(builder.svgCode).toBe(svgOf('[external-glyph-space=2]||XKarl'));
    });
  });

  describe('when a caption is drawn', () => {
    it('keeps the caption\'s letters where they stand with nothing written', () => {
      expect(captionOf('[letter-space=2]||B313{Karl}')).toBe(captionOf('B313{Karl}'));
    });

    it('keeps them under the older name too', () => {
      expect(captionOf('[external-glyph-space=2]||B313{Karl}')).toBe(captionOf('B313{Karl}'));
    });
  });
});
