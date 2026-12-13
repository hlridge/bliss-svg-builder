/**
 * Pins the room a line makes left of its start for a character that a
 * spacing under zero carries there: the whole line moves right by as much as
 * the character stands left of the start, so the picture begins at its
 * leftmost character and ends at its rightmost ink, with nothing cut off and
 * no empty stretch.
 *
 * Covers:
 * - A kerning marker far under zero, relative and absolute: the character
 *   it carries left of the first one stands at the picture's start and the
 *   first one after it, as far apart as written.
 * - A letter spacing far under zero, on a text between two symbols and on a
 *   text alone: the leftmost letter stands at the picture's start and the
 *   picture is as wide as what is drawn.
 * - A character carried left of the start from a later word.
 * - A character carried left of its own word's start but not of the line's:
 *   no room, and the picture ends at the rightmost ink.
 * - The room beside the room the first character's indicator needs: the
 *   larger of the two; a carried character's own indicator is read as the
 *   first character's is.
 * - A carried character whose indicator starts right of the character's
 *   start: the character itself is the leftmost.
 * - A character with no parts and a word with no characters left of the
 *   start: no room, as the save omits them.
 * - A character with no base part: no reach is read for it, as before.
 * - The picture cropped to its ink: the same crop, counted from the start.
 * - Controls: a kerning under zero that carries nothing past the start, and
 *   the first character's indicator alone.
 * - The save: the positions are drawn, never written.
 *
 * Does NOT cover:
 * - What a letter spacing does to each letter's place, see
 *   `BlissSVGBuilder.letter-space.test.js` and
 *   `BlissSVGBuilder.font-run-letter-space.test.js`.
 * - Real browsers, see
 *   `tests/browser/BlissSVGBuilder.font-run-letters.browser.test.js`.
 * - Ink inside a character that lies left of the character's own start past
 *   its first indicator (`B291;B81;B86:-3`): still drawn past the left edge
 *   (backlog row "The first character's overhang reads only its first
 *   indicator").
 * - The line's base width and `center` where the last character stands left
 *   of the first (backlog row "With a word space narrower than the character
 *   space").
 */
import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

const HEART = 'a2,2 0 1,1 4,0a2,2 0 1,1 4,0q0,3 -4,6q-4,-3 -4,-6';
const heartAt = (x) => `M${x},10${HEART}`;
const squareAt = (x) => `M${x},8h8M${x},16h8M${x},8v8M${x + 8},8v8`;

const viewBoxOf = (input) => new BlissSVGBuilder(input).svgCode.match(/viewBox="([^"]*)"/)[1];
const drawnOf = (input) => [...new BlissSVGBuilder(input).svgCode.matchAll(/ d="([^"]*)"/g)].map((match) => match[1]).join('');
// Where the ink of everything drawn starts and ends, and the picture's own
// start and end without its margins.
const spansOf = (input) => {
  const builder = new BlissSVGBuilder(`[margin=0]||${input}`);
  const [x, , width] = builder.svgCode.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
  const { minX, maxX } = builder.composition.effectiveBounds;
  return { ink: [minX, maxX], picture: [x, x + width] };
};

describe('BlissSVGBuilder room left of the start', () => {
  describe('when a kerning marker carries a character left of the first one', () => {
    it('draws the carried character at the start and the first one after it', () => {
      // heart at 0, square 20 back from its place at 10: the square stands
      // 10 left of the heart, so the line moves 10 to the right
      expect(drawnOf('B313/RK:-20/B291')).toBe(heartAt(10) + squareAt(0));
      expect(viewBoxOf('B313/RK:-20/B291')).toBe('-0.75 -0.75 19.5 21.5');
    });

    it('draws the same for an absolute kerning', () => {
      expect(drawnOf('B313/AK:-20/B291')).toBe(heartAt(12) + squareAt(0));
      expect(viewBoxOf('B313/AK:-20/B291')).toBe('-0.75 -0.75 21.5 21.5');
    });

    it('draws a character after the carried one where its own spacing puts it', () => {
      expect(drawnOf('B313/RK:-20/B291/B313')).toBe(heartAt(10) + squareAt(0) + heartAt(10));
      expect(viewBoxOf('B313/RK:-20/B291/B313')).toBe('-0.75 -0.75 19.5 21.5');
    });

    it('holds all the ink in the picture', () => {
      const { ink, picture } = spansOf('B313/RK:-20/B291');
      expect(ink).toEqual([0, 18]);
      expect(picture).toEqual([0, 18]);
    });
  });

  describe('when a letter spacing carries letters left of the first character', () => {
    it.each([
      ['[letter-space=-10]', 'B313/!Karl!/B291'],
      ['[letter-space=-10]', '!Karl!'],
      ['[letter-space=-50]', 'B313/!Karl!/B291'],
      ['[letter-space=-3]', '!Karl!'],
    ])('starts the picture of %s||%s at its leftmost letter and ends it at its rightmost ink', (option, input) => {
      const builder = new BlissSVGBuilder(`${option};margin=0]||${input}`.replace('];', ';'));
      const [x, , width] = builder.svgCode.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
      const letters = builder.elements.children[0].children;
      const starts = letters.map((letter) => letter.x);
      const ends = letters.map((letter) => letter.x + letter.width);
      expect(x).toBe(0);
      expect(Math.min(...starts)).toBeCloseTo(0, 10);
      expect(width).toBeCloseTo(Math.max(...ends), 4);
    });

    it('moves no letter against another', () => {
      // counted from the first symbol: the line as a whole moved right
      const placesOf = (input) => new BlissSVGBuilder(input).elements.children[0].children
        .map((letter, _, letters) => letter.x - letters[0].x);
      expect(placesOf('[letter-space=-10]||B313/!Karl!/B291')).toEqual(
        placesOf('B313/!Karl!/B291').map((x, index) => expect.closeTo(x + [0, 0, -10, -20, -30, -30][index], 4)),
      );
    });

    it('leaves a spacing that carries nothing past the start where it was', () => {
      expect(viewBoxOf('[letter-space=-2]||B313/!Karl!/B291')).toBe('-0.75 -0.75 24.9663 21.5');
      expect(new BlissSVGBuilder('[letter-space=-2]||B313/!Karl!/B291').composition.baseX).toBe(0);
    });
  });

  describe('when the carried character stands in a later word', () => {
    it('makes the room for the whole line', () => {
      // second word at 16; its heart 40 back from 26 stands at -14
      expect(drawnOf('B313//B291/RK:-40/B313')).toBe(heartAt(14) + squareAt(30) + heartAt(0));
      expect(viewBoxOf('B313//B291/RK:-40/B313')).toBe('-0.75 -0.75 39.5 21.5');
    });

    it('makes no room for one that stays right of the line\'s start, and ends the picture at the rightmost ink', () => {
      // the heart 20 back from 26 stands at 6: left of its word, not of the line
      expect(drawnOf('B313//B291/RK:-20/B313')).toBe(heartAt(0) + squareAt(16) + heartAt(6));
      expect(viewBoxOf('B313//B291/RK:-20/B313')).toBe('-0.75 -0.75 25.5 21.5');
    });

    it('places the word after it where the carried character ends', () => {
      // the next word follows the last character of the word before it
      expect(drawnOf('B313//B291/RK:-20/B313//B291')).toBe(heartAt(0) + squareAt(16) + heartAt(6) + squareAt(22));
      expect(viewBoxOf('B313//B291/RK:-20/B313//B291')).toBe('-0.75 -0.75 31.5 21.5');
    });
  });

  describe('when an indicator reaches left of its character as well', () => {
    it('makes the larger room where the first character has the indicator', () => {
      // B1 is a line at x=0 under an indicator 2 wide, so the indicator needs
      // 1; the square stands 18 left of the line
      const { ink, picture } = spansOf('B1;B99/RK:-20/B291');
      expect(ink).toEqual([0, 19]);
      expect(picture).toEqual([0, 19]);
      expect(drawnOf('B1;B99/RK:-20/B291')).toContain(squareAt(0));
    });

    it('reads the indicator of the carried character as it reads the first character\'s', () => {
      // the line of B1 stands at -10 and its indicator reaches to -11
      const { ink, picture } = spansOf('B313/RK:-20/B1;B99');
      expect(ink).toEqual([0, 19]);
      expect(picture).toEqual([0, 19]);
      expect(drawnOf('B313/RK:-20/B1;B99')).toContain(heartAt(11));
    });
  });

  describe('when the carried character has an indicator narrower than it', () => {
    it('starts the picture at the character, not at its indicator', () => {
      // pins the reach held at 0: the indicator of B291 starts 3 right of
      // the square's start, and the square is the leftmost ink
      expect(drawnOf('B313/RK:-20/B291;B81')).toContain(heartAt(10));
      expect(drawnOf('B313/RK:-20/B291;B81')).toContain('M0,8h8M0,16h8M0,8v8M8,8v8');
      expect(viewBoxOf('B313/RK:-20/B291;B81')).toBe('-0.75 -0.75 19.5 21.5');
    });
  });

  describe('when a character has no base part', () => {
    it('reads no reach for it, so ink written left of its own start stays there', () => {
      // pins the rule as it stands, here and in the last release: only a
      // character with a base part has its indicator's reach read. Whether
      // such ink gets room is the backlog row "The first character's
      // overhang reads only its first indicator".
      expect(drawnOf('B81:-3;B86')).toMatch(/^M-3,6l1,-2/);
      expect(viewBoxOf('B81:-3;B86')).toBe('-0.75 -0.75 9.5 21.5');
      expect(viewBoxOf('B313/RK:-20/B81:-3;B86')).toBe('-0.75 -0.75 19.5 21.5');
    });
  });

  describe('when what stands left of the start has no content', () => {
    const glyph = (codeName, options) => ({ parts: [{ codeName }], ...(options && { options }) });

    it('makes no room for a character with no parts, and counts no width from it', () => {
      const input = { groups: [{ glyphs: [glyph('B313'), { parts: [], options: { relativeKerning: -20 } }] }] };
      expect(drawnOf(input)).toBe(heartAt(0));
      expect(viewBoxOf(input)).toBe('-0.75 -0.75 9.5 21.5');
    });

    it('makes the same room with a word of no characters after the carried one', () => {
      // the heart at 0, the square 30 back from 10: room 20. The empty word
      // stands where the word before it ends, left of the heart.
      const carried = { glyphs: [glyph('B313'), glyph('B291', { relativeKerning: -30 })] };
      expect(drawnOf({ groups: [carried, { glyphs: [] }] })).toBe(heartAt(20) + squareAt(0));
      expect(viewBoxOf({ groups: [carried, { glyphs: [] }] })).toBe('-0.75 -0.75 29.5 21.5');
    });
  });

  describe('when the picture is cropped to its ink', () => {
    it('crops the same picture, counted from the start', () => {
      expect(viewBoxOf('[crop=auto]||B313/RK:-20/B291')).toBe('-0.75 7.25 19.5 9.5');
    });
  });

  describe('when nothing is carried past the start', () => {
    it('leaves a kerning under zero where it was', () => {
      expect(drawnOf('B313/RK:-5/B291')).toBe(heartAt(0) + squareAt(5));
      expect(viewBoxOf('B313/RK:-5/B291')).toBe('-0.75 -0.75 14.5 21.5');
    });

    it('leaves the room of the first character\'s indicator where it was', () => {
      expect(viewBoxOf('B1;B99')).toBe('-0.75 -0.75 3.5 21.5');
      expect(new BlissSVGBuilder('B1;B99').composition.baseX).toBe(1);
    });
  });

  describe('when the picture is saved', () => {
    it.each([
      'B313/RK:-20/B291',
      '[letter-space=-10]||B313/!Karl!/B291',
    ])('writes %s as it was written, and the save draws the same', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.toString()).toBe(input);
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
    });
  });
});
