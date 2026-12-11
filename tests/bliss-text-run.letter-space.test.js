import { describe, it, expect } from 'vitest';
import { layoutTextRun, letterGap, CAPTION_LETTER_SPACE } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';
import { alphabetData, textOnlyLetterShapes } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins where `layoutTextRun` says every letter of a run stands: at the font's
 * own spacing, wider or narrower by the letter spacing it is given.
 *
 * Covers:
 * - One entry for each letter: the letter, where its box starts, its advance.
 * - The font's own spacing with nothing given: a letter's full font width,
 *   less the pair's kerning.
 * - A letter spacing added in every gap, scaled with the size; a negative one.
 * - The space as a letter with the font's width.
 * - The run's box: the font's width of the run, less one cut at each end,
 *   and where it starts from the font's origin, which the outlines are
 *   written from.
 * - `letterGap`, the rule the element tree asks for two letter characters.
 * - The spacing a caption asks for, which gives its fixed gap.
 *
 * Does NOT cover:
 * - What draws each letter and the ink edges of the run, see
 *   `bliss-text-run.test.js`.
 * - The option `letter-space` that carries the number, see
 *   `BlissSVGBuilder.letter-space.test.js`.
 * - A letter's place inside a run the device's font or a drawer draws whole,
 *   see `bliss-text-run.letter-places.test.js`.
 */

// Font units of Liberation Sans: 356 to a grid unit; a letter's box is its
// font width less 136 at each end.
const FONT_UNITS = 356;
const BOTH_CUTS = 272 / FONT_UNITS;
const widthOf = (char) => (alphabetData[`X${char}`] ?? textOnlyLetterShapes[`X${char}`]).width;
const run = (text, letterSpace) => layoutTextRun(text, TEXT_EM_SIZE, {}, letterSpace);
const startsOf = (layout) => layout.letters.map((letter) => letter.x);

describe('layoutTextRun letter space', () => {
  describe('when no letter spacing is given', () => {
    it('answers one entry for each letter, in reading order', () => {
      expect(run('Karl').letters.map((entry) => entry.letter)).toEqual(['K', 'a', 'r', 'l']);
    });

    it('starts the first letter where the run\'s box starts', () => {
      const layout = run('Karl');
      expect(layout.letters[0].x).toBe(layout.box.left);
    });

    it('starts every letter\'s box the same way after where its outline is drawn from', () => {
      const layout = run('Karl');
      const afterOutline = startsOf(layout).map((x, index) => x - layout.pieces[index].x);
      expect(afterOutline).toEqual([0, 0, 0, 0].map(() => expect.closeTo(layout.box.left, 10)));
    });

    it('starts a letter drawn as a box where the box is drawn', () => {
      const layout = run('aΓ');
      expect(layout.missing).toEqual(['Γ']);
      expect(layout.letters[1].x).toBe(layout.pieces[1].x);
      expect(layout.letters[0].advance).toBeCloseTo(layout.letters[1].x - layout.letters[0].x, 10);
    });

    it('stands two letters the full font width of the first apart', () => {
      // H is 1479 font units wide, and H holds no kerning rule for H.
      const [first, second] = run('HH').letters;
      expect(second.x - first.x).toBeCloseTo(1479 / FONT_UNITS, 10);
    });

    it('takes the pair\'s kerning off the font width', () => {
      const rule = alphabetData.XT.kerningRules.o;
      expect(rule).toBeGreaterThan(0);
      const [first, second] = run('To').letters;
      expect(second.x - first.x).toBeCloseTo(widthOf('T') + BOTH_CUTS - rule, 10);
    });

    it('reports as a letter\'s advance the way to the start of the next', () => {
      const { letters } = run('To');
      expect(letters[0].advance).toBeCloseTo(letters[1].x - letters[0].x, 10);
    });

    it('reports a no-break space, a tab and a line break as the space each is drawn as', () => {
      const nbsp = String.fromCharCode(0xA0);
      expect(run(`a${nbsp}b\tc\nd`).letters.map((entry) => entry.letter)).toEqual(['a', ' ', 'b', ' ', 'c', ' ', 'd']);
    });

    it('reports the last letter\'s advance as the width of its box', () => {
      expect(run('To').letters[1].advance).toBeCloseTo(widthOf('o'), 10);
    });

    it('gives the space the font\'s width', () => {
      const { letters } = run('a b');
      expect(letters.map((entry) => entry.letter)).toEqual(['a', ' ', 'b']);
      // The space is 569 font units wide, and holds no kerning rule for b.
      expect(textOnlyLetterShapes['X '].kerningRules.b).toBeUndefined();
      expect(letters[2].x - letters[1].x).toBeCloseTo(569 / FONT_UNITS, 10);
    });
  });

  describe('when a letter spacing is given', () => {
    it('adds the number in every gap', () => {
      const plain = startsOf(run('Karl'));
      const wide = startsOf(run('Karl', 0.5));
      expect(wide.map((x, index) => x - plain[index])).toEqual([0, 0.5, 1, 1.5].map((n) => expect.closeTo(n, 10)));
    });

    it('narrows every gap by a negative number', () => {
      const plain = startsOf(run('Karl'));
      const narrow = startsOf(run('Karl', -0.2));
      expect(narrow[3] - plain[3]).toBeCloseTo(-0.6, 10);
    });

    it('lays the run out as with none for 0', () => {
      expect(run('Karl', 0)).toEqual(run('Karl'));
    });

    it('adds it next to a letter drawn as a box too', () => {
      const plain = layoutTextRun('aΓ', TEXT_EM_SIZE, {});
      const wide = layoutTextRun('aΓ', TEXT_EM_SIZE, {}, 0.5);
      expect(wide.pieces[1].x - plain.pieces[1].x).toBeCloseTo(0.5, 10);
    });

    it('scales the number with the size', () => {
      const half = TEXT_EM_SIZE / 2;
      const plain = layoutTextRun('HH', half, {});
      const wide = layoutTextRun('HH', half, {}, 0.5);
      expect(plain.letters[1].x - plain.letters[0].x).toBeCloseTo(1479 / FONT_UNITS / 2, 10);
      expect(wide.letters[1].x - plain.letters[1].x).toBeCloseTo(0.25, 10);
    });
  });

  describe('when asked for the box of the run', () => {
    it('answers the font\'s width of the run less one cut at each end', () => {
      // K 1366, a 1139, r 682, l 455 font units; no pair of them is kerned.
      const fontWidth = (1366 + 1139 + 682 + 455) / FONT_UNITS;
      const { box } = run('Karl');
      expect(box.right - box.left).toBeCloseTo(fontWidth - BOTH_CUTS, 10);
    });

    it('starts the box the cut after the font\'s origin, which the first outline is written from', () => {
      const layout = run('Karl');
      expect(layout.pieces[0].x).toBe(0);
      // The cut is 136 font units; the data keeps it to seven decimals.
      expect(layout.box.left).toBeCloseTo(136 / FONT_UNITS, 6);
    });

    it('starts the box as far in, by the size', () => {
      const half = layoutTextRun('Karl', TEXT_EM_SIZE / 2, {});
      expect(half.box.left).toBeCloseTo(run('Karl').box.left / 2, 10);
    });

    // pins the outlines to the font\'s origin: written from the box\'s start,
    // every caption letter would move a last digit whenever the cut moves
    it('measures a letter\'s ink from the font\'s own origin, not from its box', () => {
      const inFont = pathInkBounds(alphabetData.XH.getPath());
      expect(run('H').inkLeft).toBe(inFont.minX);
      expect(run('H').inkRight).toBe(inFont.maxX);
    });

    it('writes a letter\'s outline from the font\'s own origin', () => {
      const written = pathInkBounds(run('H').pieces[0].d);
      expect(written.minX).toBeCloseTo(pathInkBounds(alphabetData.XH.getPath()).minX, 4);
    });

    it('ends the box at the end of the last letter\'s own box', () => {
      const layout = run('Karl');
      expect(layout.box.right).toBeCloseTo(layout.letters[3].x + widthOf('l'), 10);
    });

    it('widens the box by the letter spacing in every gap', () => {
      expect(run('Karl', 0.5).box.right - run('Karl').box.right).toBeCloseTo(1.5, 10);
    });

    it('counts a space at the end by its box', () => {
      const { box } = run('a ');
      expect(box.right - box.left).toBeCloseTo(widthOf('a') + BOTH_CUTS + widthOf(' '), 10);
    });

    it('answers an empty box for an empty run', () => {
      const layout = run('');
      expect(layout.box).toEqual({ left: 0, right: 0 });
      expect(layout.letters).toEqual([]);
    });

    it('answers the ink edges for a run with a letter drawn as a box', () => {
      const layout = run('aΓ');
      expect(layout.box).toEqual({ left: layout.inkLeft, right: layout.inkRight });
    });
  });

  describe('when the device\'s font or a drawer draws the whole run', () => {
    it('answers a place for each letter and the ink edges as the box for a measured run', () => {
      const measurer = () => ({ advance: 9, inkLeft: 0.5, inkRight: 8.5 });
      const layout = layoutTextRun('Γεια', TEXT_EM_SIZE, { measurer }, 0.5);
      expect(layout.letters.map((entry) => entry.letter)).toEqual(['Γ', 'ε', 'ι', 'α']);
      expect(layout.box).toEqual({ left: 0.5, right: 8.5 });
    });

    it('answers a place for each letter and the ink edges as the box for a drawn run', () => {
      const drawer = () => ({ path: 'M1,-4h2v4h-2z', advance: 4 });
      const layout = layoutTextRun('Γ', TEXT_EM_SIZE, { drawer });
      expect(layout.letters.map((entry) => entry.letter)).toEqual(['Γ']);
      expect(layout.box).toEqual({ left: 1, right: 3 });
    });
  });

  describe('when the tree asks for the room between two letter characters', () => {
    it('answers both cuts where nothing is kerned or spaced', () => {
      expect(letterGap()).toBe(BOTH_CUTS);
    });

    it('takes the kerning off and adds the letter spacing', () => {
      expect(letterGap(0.25, 0.5)).toBeCloseTo(BOTH_CUTS - 0.25 + 0.5, 12);
    });

    it('scales the room with the size', () => {
      expect(letterGap(0.25, 0.5, 0.5)).toBeCloseTo((BOTH_CUTS - 0.25 + 0.5) / 2, 12);
    });
  });

  describe('when a caption asks for its fixed gap', () => {
    it('gets exactly 0.8 between the boxes of two letters', () => {
      // pins the float identity a caption picture's bytes stand on
      expect(letterGap(0, CAPTION_LETTER_SPACE)).toBe(0.8);
    });

    it('lays a caption out 0.8 less both cuts wider in every gap than a text', () => {
      const text = startsOf(run('Karl'));
      const caption = startsOf(run('Karl', CAPTION_LETTER_SPACE));
      expect(caption[1] - text[1]).toBeCloseTo(0.8 - BOTH_CUTS, 12);
    });
  });
});
