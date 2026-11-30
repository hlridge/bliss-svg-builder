import { describe, it, expect } from 'vitest';
import { placeCaptions } from '../src/lib/bliss-caption-layout.js';

/**
 * Pins `placeCaptions`: where each caption of a line stands, worked out from
 * the band the picture keeps, the picture's caption values, and each word's
 * geometry. Pure arithmetic: no text, no letter shape, no builder.
 *
 * Covers:
 * - A row's baseline and outer edge under the band and above it, from the
 *   caption size and the fixed distance alone.
 * - The offset, the test for symbols in the way, and the two backups, `push`
 *   and `stay`.
 * - A symbol that reaches past the band on the side of its caption: in the
 *   way by its whole reach, and a push ends at it.
 * - One decision for every caption that takes the picture's values; the
 *   whole-line caption in the row beyond the word captions.
 * - A caption whose word wrote an offset or a backup: placed alone.
 * - A word's own side and size; the outer edge of each side's stack.
 * - Where a caption is centred: on its word, its counted words, the line.
 * - The second reading of where a push ends (`clear-of-lines`).
 * - The two flip backups, `flip-push` and `flip-stay`: the other side first,
 *   then a push or a stay there; shared, alone, and with the whole-line
 *   caption; and the second reading of the offset through a flip (`up-down`).
 *
 * Does NOT cover:
 * - Which captions are drawn at all, and the values read from the options,
 *   see `BlissSVGBuilder.captions.test.js`.
 * - The room a wide caption gives its word, see
 *   `BlissSVGBuilder.caption-rooms.test.js`.
 */

const BAND = { top: 0, bottom: 20 };
const PICTURE = { band: BAND, position: 'bottom', offset: 0, fallback: 'push', size: 3.4 };

// A word as the layout sees it: where it stands, and the box of each part.
const word = (left, minY, maxY, caption) => ({ left, right: left + 8, boxes: [{ minY, maxY }], caption });
const place = (overrides) => placeCaptions({ ...PICTURE, line: { left: 0, right: 8 }, ...overrides });

describe('placeCaptions', () => {
  describe('when one word has a caption and nothing else is written', () => {
    it('stands the baseline a distance and the row\'s upper part under the band', () => {
      const placed = place({ words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(23.2524, 9);
    });

    it('ends the stack at the bottom of that row', () => {
      const placed = place({ words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.bottom).toBeCloseTo(23.9494, 9);
      expect(placed.top).toBeNull();
    });

    it('reports that no backup acted', () => {
      expect(place({ words: [word(0, 8, 16, { span: 1 })] }).words[0].backup).toBeNull();
    });

    it('answers nothing for a word that has no caption', () => {
      const placed = place({ words: [word(0, 8, 16, { span: 1 }), word(16, 8, 16)] });
      expect(placed.words[1]).toBeNull();
      expect(placed.line).toBeNull();
    });
  });

  describe('when the picture asks for the top', () => {
    it('stands the baseline a distance and the row\'s lower part above the band', () => {
      const placed = place({ position: 'top', words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(-1.447, 9);
    });

    it('ends the stack at the top of that row, and has none at the bottom', () => {
      const placed = place({ position: 'top', words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.top).toBeCloseTo(-3.9494, 9);
      expect(placed.bottom).toBeNull();
    });
  });

  describe('when no caption is drawn at all', () => {
    it('has no stack on either side', () => {
      const placed = place({ words: [word(0, 8, 16)] });
      expect(placed).toEqual({ words: [null], line: null, top: null, bottom: null });
    });
  });

  describe('when the picture writes a caption size', () => {
    it('sizes the row from it', () => {
      const placed = place({ size: 5, words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(24.43, 9);
      expect(placed.bottom).toBeCloseTo(25.455, 9);
    });
  });

  describe('when the offset is negative and the symbols leave room', () => {
    it('moves the row one zone in', () => {
      const placed = place({ offset: -4, words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.bottom).toBeCloseTo(19.9494, 9);
      expect(placed.words[0].backup).toBeNull();
    });

    it('counts a line that lies exactly on the near edge as not in the way', () => {
      const placed = place({ offset: -2, words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
      expect(placed.bottom).toBeCloseTo(21.9494, 9);
    });

    it('compares at the precision the picture is written in', () => {
      const placed = place({ offset: -2, words: [word(0, 8, 18.00004, { span: 1 })] });
      expect(placed.words[0].backup).toBeNull();
      expect(place({ offset: -2, words: [word(0, 8, 18.00006, { span: 1 })] }).words[0].backup).toBe('push');
    });

    it('moves a row at the top one zone in', () => {
      const placed = place({ position: 'top', offset: -4, words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.top).toBeCloseTo(0.0506, 9);
    });
  });

  describe('when the symbols are in the way', () => {
    it('pushes the row back out to the edge of the band', () => {
      const placed = place({ offset: -4, words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.words[0].backup).toBe('push');
    });

    it('leaves the row where the offset puts it with stay', () => {
      const placed = place({ offset: -4, fallback: 'stay', words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[0].backup).toBe('stay');
    });

    it('pushes a row at the top back out, when a symbol reaches above the near edge', () => {
      const placed = place({ position: 'top', offset: -4, words: [word(0, 2, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(-1.447, 9);
      expect(placed.words[0].backup).toBe('push');
    });

    it('counts a symbol exactly on the near edge at the top as not in the way', () => {
      const placed = place({ position: 'top', offset: -4, words: [word(0, 4, 16, { span: 1 })] });
      expect(placed.words[0].backup).toBeNull();
    });

    it('moves every caption of the line when only one word is in the way', () => {
      const placed = place({ offset: -4, words: [word(0, 8, 16, { span: 1 }), word(16, 8, 18, { span: 1 })] });
      expect(placed.words.map((caption) => caption.baseline)).toEqual([placed.words[0].baseline, placed.words[0].baseline]);
      expect(placed.words[0].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.words[0].backup).toBe('push');
    });

    it('does not count a word that carries no caption', () => {
      const placed = place({ offset: -4, words: [word(0, 8, 16, { span: 1 }), word(16, 8, 18)] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
    });

    it('counts a word a counted caption reaches', () => {
      const placed = place({ offset: -4, words: [word(0, 8, 16, { span: 2 }), word(16, 8, 18)] });
      expect(placed.words[0].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.words[0].backup).toBe('push');
    });

    it('counts no word past the ones a count reaches', () => {
      const placed = place({ offset: -4, words: [word(0, 8, 16, { span: 2 }), word(16, 8, 16), word(32, 8, 18)] });
      expect(placed.words[0].backup).toBeNull();
    });
  });

  describe('when a flip backup finds room on the other side', () => {
    it.each(['flip-push', 'flip-stay'])('stands the row there, as far in as the offset says, with %s', (fallback) => {
      const placed = place({ offset: -4, fallback, words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.words[0].backup).toBe('flip');
    });

    it('has a stack at the top only', () => {
      const placed = place({ offset: -4, fallback: 'flip-stay', words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.top).toBeCloseTo(0.0506, 9);
      expect(placed.bottom).toBeNull();
    });

    it('goes from the top to the bottom the same way', () => {
      const placed = place({ position: 'top', offset: -4, fallback: 'flip-push', words: [word(0, 2, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[0].backup).toBe('flip');
      expect(placed.bottom).toBeCloseTo(19.9494, 9);
      expect(placed.top).toBeNull();
    });

    it.each(['flip-push', 'flip-stay'])('leaves the row on its side where nothing is in the way, with %s', (fallback) => {
      const placed = place({ offset: -4, fallback, words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[0].backup).toBeNull();
    });
  });

  describe('when a flip backup finds symbols in the way on the other side too', () => {
    it('pushes the row out to the edge of the band there with flip-push', () => {
      const placed = place({ offset: -4, fallback: 'flip-push', words: [word(0, 2, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(-1.447, 9);
      expect(placed.words[0].backup).toBe('flip-push');
      expect(placed.top).toBeCloseTo(-3.9494, 9);
      expect(placed.bottom).toBeNull();
    });

    it('leaves the row where the offset puts it there with flip-stay', () => {
      const placed = place({ offset: -4, fallback: 'flip-stay', words: [word(0, 2, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.words[0].backup).toBe('flip-stay');
    });

    it('counts a symbol exactly on the near edge of the other side as not in the way', () => {
      const placed = place({ offset: -4, fallback: 'flip-push', words: [word(0, 4, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.words[0].backup).toBe('flip');
    });

    it('ends a flipped push at a symbol that reaches past the band there', () => {
      const placed = place({
        band: { top: 4, bottom: 20 }, offset: -4, fallback: 'flip-push', words: [word(0, 2, 18, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(0.553, 9);
      expect(placed.words[0].backup).toBe('flip-push');
    });

    it('ends a flipped push just clear of the lines under that reading', () => {
      const placed = place({
        pushTarget: 'clear-of-lines', offset: -4, fallback: 'flip-push', words: [word(0, 2, 18, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(0.553, 9);
    });
  });

  describe('when several captions share a flip', () => {
    it('moves every caption of the line to the other side when only one word is in the way', () => {
      const placed = place({
        offset: -4, fallback: 'flip-stay', words: [word(0, 8, 16, { span: 1 }), word(16, 8, 18, { span: 1 })],
      });
      expect(placed.words.map((caption) => caption.baseline)).toEqual([placed.words[0].baseline, placed.words[0].baseline]);
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.words.map((caption) => caption.backup)).toEqual(['flip', 'flip']);
    });

    it('counts every word of the row on the other side too', () => {
      const placed = place({
        offset: -4, fallback: 'flip-push', words: [word(0, 2, 16, { span: 1 }), word(16, 8, 18, { span: 1 })],
      });
      expect(placed.words.map((caption) => caption.baseline)).toEqual([placed.words[0].baseline, placed.words[0].baseline]);
      expect(placed.words[0].baseline).toBeCloseTo(-1.447, 9);
      expect(placed.words[1].backup).toBe('flip-push');
    });

    it('takes the whole-line caption along, in the row beyond the word captions', () => {
      const placed = place({
        offset: -4, fallback: 'flip-stay', lineCaption: true, words: [word(0, 8, 18, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.line.baseline).toBeCloseTo(0.0506 - 1.447, 9);
      expect(placed.line.backup).toBe('flip');
      expect(placed.top).toBeCloseTo(0.0506 - 3.9494, 9);
      expect(placed.bottom).toBeNull();
    });

    it('stands a flipped whole-line caption beyond a caption its word put on that side', () => {
      const placed = place({
        offset: -4, fallback: 'flip-stay', lineCaption: true, words: [word(0, 8, 18, { span: 1, position: 'top' })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.words[0].backup).toBeNull();
      expect(placed.line.baseline).toBeCloseTo(0.0506 - 1.447, 9);
      expect(placed.line.backup).toBe('flip');
    });

    it('flips a caption alone where its word wrote the backup', () => {
      const placed = place({
        offset: -4, words: [word(0, 8, 18, { span: 1, fallback: 'flip-stay' }), word(16, 8, 18, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.words[0].backup).toBe('flip');
      expect(placed.words[1].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.words[1].backup).toBe('push');
      expect(placed.top).toBeCloseTo(0.0506, 9);
      expect(placed.bottom).toBeCloseTo(23.9494, 9);
    });

    it('lets the rows of the two sides cross where each side flips', () => {
      const placed = place({
        offset: -4,
        fallback: 'flip-stay',
        words: [word(0, 8, 18, { span: 1 }), word(16, 2, 16, { span: 1, position: 'top' })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(2.553, 9);
      expect(placed.words[1].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words.map((caption) => caption.backup)).toEqual(['flip', 'flip']);
    });

    it('reaches out at the edge a flipped row has passed', () => {
      const placed = place({ offset: -30, fallback: 'flip-stay', words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(28.553, 9);
      expect(placed.top).toBeCloseTo(26.0506, 9);
      expect(placed.bottom).toBeCloseTo(29.25, 9);
    });
  });

  describe('when the number keeps its up or down direction through a flip', () => {
    it('stands the row as far up from the other edge as it stood from the asked one', () => {
      const placed = place({
        flipOffset: 'up-down', offset: -4, fallback: 'flip-stay', words: [word(0, 8, 18, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(-5.447, 9);
      expect(placed.words[0].backup).toBe('flip');
      expect(placed.top).toBeCloseTo(-7.9494, 9);
    });

    it('brings a number that pointed outward into the band on the other side', () => {
      const cropped = { top: 0, bottom: 16 };
      const outward = place({ band: cropped, offset: 1, fallback: 'flip-stay', words: [word(0, 8, 18, { span: 1 })] });
      expect(outward.words[0].baseline).toBeCloseTo(-2.447, 9);
      const downward = place({
        band: cropped, flipOffset: 'up-down', offset: 1, fallback: 'flip-stay', words: [word(0, 8, 18, { span: 1 })],
      });
      expect(downward.words[0].baseline).toBeCloseTo(-0.447, 9);
      expect(downward.words[0].backup).toBe('flip');
    });

    it('tests the other side at the place that direction gives', () => {
      const placed = place({
        flipOffset: 'up-down', offset: -4, fallback: 'flip-push', words: [word(0, 2, 18, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(-5.447, 9);
      expect(placed.words[0].backup).toBe('flip');
    });
  });

  describe('when a crop moves the band', () => {
    it('counts the rows from the band that was kept', () => {
      const band = { top: 4, bottom: 20 };
      const dotted = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 16 }, { minY: 4, maxY: 6 }], caption: { span: 1 } };
      expect(place({ band, words: [dotted] }).words[0].baseline).toBeCloseTo(23.2524, 9);
      expect(place({ band, position: 'top', words: [dotted] }).words[0].baseline).toBeCloseTo(2.553, 9);
    });

    it('asks nothing of a part on the side away from the caption', () => {
      const band = { top: 6, bottom: 20 };
      const dotted = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 16 }, { minY: 4, maxY: 6 }], caption: { span: 1 } };
      const placed = place({ band, words: [dotted] });
      expect(placed.words[0].backup).toBeNull();
      expect(placed.words[0].baseline).toBeCloseTo(23.2524, 9);
    });

    it('counts a line that lies exactly on the edge of the band, and ends its push there', () => {
      const band = { top: 0, bottom: 16 };
      const based = { left: 0, right: 8, boxes: [{ minY: 16, maxY: 16 }], caption: { span: 1 } };
      const placed = place({ band, offset: -2, words: [based] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
    });

    it('never finds a word that draws nothing in the way', () => {
      const band = { top: 0, bottom: 16 };
      const empty = { left: 0, right: 8, boxes: [], caption: { span: 1 } };
      const placed = place({ band, offset: -4, words: [empty] });
      expect(placed.words[0].backup).toBeNull();
      expect(placed.words[0].baseline).toBeCloseTo(15.2524, 9);
    });
  });

  // A crop cuts no ink on purpose: where a caption grows the picture, the
  // symbol is drawn whole, so what a word shows past the band on the caption's
  // side is in the way like any other line.
  describe('when a symbol reaches past the band on the side of its caption', () => {
    const cropped = { top: 0, bottom: 16 };

    it('ends a push at the furthest line of the symbol, with the distance before the row', () => {
      const placed = place({ band: cropped, words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
      expect(placed.bottom).toBeCloseTo(21.9494, 9);
    });

    it('leaves the row at the edge of the band with stay', () => {
      const placed = place({ band: cropped, fallback: 'stay', words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].backup).toBe('stay');
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.bottom).toBeCloseTo(19.9494, 9);
    });

    it('ends the push at the same line under the other reading of where a push ends', () => {
      const placed = place({ band: cropped, pushTarget: 'clear-of-lines', words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
    });

    it('counts the offset from the band, so one that does not clear the symbol adds nothing to the push', () => {
      const placed = place({ band: cropped, offset: 1, words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
    });

    it('leaves a row alone that its offset puts at the furthest line of the symbol or beyond it', () => {
      const atTheLine = place({ band: cropped, offset: 2, words: [word(0, 8, 18, { span: 1 })] });
      expect(atTheLine.words[0].backup).toBeNull();
      expect(atTheLine.words[0].baseline).toBeCloseTo(21.2524, 9);
      const beyond = place({ band: cropped, offset: 3, words: [word(0, 8, 18, { span: 1 })] });
      expect(beyond.words[0].backup).toBeNull();
      expect(beyond.words[0].baseline).toBeCloseTo(22.2524, 9);
    });

    it('pushes a row its offset moved in out to the furthest line of the symbol', () => {
      const band = { top: 0, bottom: 16 };
      const crossing = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 18 }], caption: { span: 1 } };
      expect(place({ band, offset: 0, words: [crossing] }).words[0].backup).toBe('push');
      const placed = place({ band, offset: -1, words: [crossing] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
    });

    it('counts a part that lies wholly under the band', () => {
      const band = { top: 0, bottom: 16 };
      const tailed = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 14 }, { minY: 16, maxY: 18 }], caption: { span: 1 } };
      const placed = place({ band, offset: -2, words: [tailed] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
    });

    it('counts a word the band kept nothing of', () => {
      const band = { top: 0, bottom: 4 };
      const placed = place({ band, offset: -4, words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
    });

    it('ends the push at the furthest of the lines in the way', () => {
      const placed = place({ band: cropped, words: [word(0, 8, 17, { span: 1 }), word(16, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
      expect(placed.words[1].baseline).toBeCloseTo(21.2524, 9);
    });

    it('counts a part that lies wholly above the band for a caption at the top', () => {
      const band = { top: 6, bottom: 20 };
      const dotted = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 16 }, { minY: 4, maxY: 6 }], caption: { span: 1 } };
      const placed = place({ band, position: 'top', offset: -1, words: [dotted] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(4 - 0.75 - 0.697, 9);
    });

    it('ends a push at the top at the highest line of the symbol', () => {
      const band = { top: 6, bottom: 20 };
      const crossing = { left: 0, right: 8, boxes: [{ minY: 4, maxY: 16 }], caption: { span: 1 } };
      const placed = place({ band, position: 'top', offset: 0, words: [crossing] });
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[0].baseline).toBeCloseTo(4 - 0.75 - 0.697, 9);
      expect(placed.top).toBeCloseTo(4 - 0.75 - 3.1994, 9);
      expect(place({ band, position: 'top', offset: -1, words: [crossing] }).words[0].backup).toBe('push');
    });

    it('does not count a word that carries no caption', () => {
      const placed = place({ band: cropped, words: [word(0, 8, 16, { span: 1 }), word(16, 8, 18)] });
      expect(placed.words[0].backup).toBeNull();
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
    });

    it('moves every caption of the row when one word reaches past the band', () => {
      const placed = place({ band: cropped, words: [word(0, 8, 16, { span: 1 }), word(16, 8, 18, { span: 1 })] });
      expect(placed.words.map((caption) => caption.backup)).toEqual(['push', 'push']);
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
      expect(placed.words[1].baseline).toBeCloseTo(21.2524, 9);
    });

    it('counts every word for the whole-line caption', () => {
      const placed = place({ band: cropped, lineCaption: true, words: [word(0, 8, 16), word(16, 8, 18)] });
      expect(placed.line.backup).toBe('push');
      expect(placed.line.baseline).toBeCloseTo(21.2524, 9);
    });

    it('stands the whole-line caption beyond a row that was pushed past the band', () => {
      const placed = place({ band: cropped, lineCaption: true, words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
      expect(placed.line.baseline).toBeCloseTo(21.9494 + 0.75 + 2.5024, 9);
    });

    it('keeps a caption placed alone where its own backup says stay, and pushes the row', () => {
      const placed = place({
        band: cropped,
        words: [word(0, 8, 18, { span: 1, fallback: 'stay' }), word(16, 8, 18, { span: 1 })],
      });
      expect(placed.words[0].backup).toBe('stay');
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[1].backup).toBe('push');
      expect(placed.words[1].baseline).toBeCloseTo(21.2524, 9);
    });
  });

  describe('when the line has a caption for the whole of it', () => {
    it('takes the first row when no word has a caption', () => {
      const placed = place({ lineCaption: true, words: [word(0, 8, 16)] });
      expect(placed.line.baseline).toBeCloseTo(23.2524, 9);
      expect(placed.bottom).toBeCloseTo(23.9494, 9);
    });

    it('takes the row beyond the word captions', () => {
      const placed = place({ lineCaption: true, words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.line.baseline).toBeCloseTo(27.2018, 9);
      expect(placed.bottom).toBeCloseTo(27.8988, 9);
    });

    it('takes the row beyond them at the top too', () => {
      const placed = place({ position: 'top', lineCaption: true, words: [word(0, 8, 16, { span: 1 })] });
      expect(placed.line.baseline).toBeCloseTo(-3.9494 - 0.75 - 0.697, 9);
      expect(placed.top).toBeCloseTo(-3.9494 - 0.75 - 0.697 - 2.5024, 9);
    });

    it('counts every word, also one with no caption of its own', () => {
      const placed = place({ offset: -4, lineCaption: true, words: [word(0, 8, 16), word(16, 8, 18)] });
      expect(placed.line.baseline).toBeCloseTo(23.2524, 9);
      expect(placed.line.backup).toBe('push');
    });

    it('is placed on a line that holds no word', () => {
      const placed = place({ lineCaption: true, words: [] });
      expect(placed.line.baseline).toBeCloseTo(23.2524, 9);
      expect(placed.line.backup).toBeNull();
    });

    it('stays on the picture\'s side when a word puts its own caption on the other', () => {
      const placed = place({ lineCaption: true, words: [word(0, 8, 16, { span: 1, position: 'top' })] });
      expect(placed.line.baseline).toBeCloseTo(23.2524, 9);
      expect(placed.words[0].baseline).toBeCloseTo(-1.447, 9);
    });

    it('takes the row beyond a caption that was placed alone further out', () => {
      const placed = place({ lineCaption: true, words: [word(0, 8, 16, { span: 1, offset: 2 })] });
      expect(placed.words[0].baseline).toBeCloseTo(25.2524, 9);
      expect(placed.line.baseline).toBeCloseTo(25.9494 + 0.75 + 2.5024, 9);
    });

    it('starts from the edge the picture gives when a caption placed alone stands further in', () => {
      const placed = place({ lineCaption: true, words: [word(0, 8, 16, { span: 1, offset: -4 })] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.line.baseline).toBeCloseTo(23.2524, 9);
    });
  });

  describe('when a word writes values for its own caption', () => {
    it('stands every caption of a row on one baseline, sized by the largest', () => {
      const placed = place({ words: [word(0, 8, 16, { span: 1, size: 5 }), word(16, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(24.43, 9);
      expect(placed.words[1].baseline).toBeCloseTo(24.43, 9);
      expect(placed.bottom).toBeCloseTo(25.455, 9);
    });

    it('puts a caption on the side its word asks for, and grows a stack on both sides', () => {
      const placed = place({ words: [word(0, 8, 16, { span: 1, position: 'top' }), word(16, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(-1.447, 9);
      expect(placed.words[1].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.top).toBeCloseTo(-3.9494, 9);
      expect(placed.bottom).toBeCloseTo(23.9494, 9);
    });

    it('places a caption whose word wrote an offset alone, and leaves the others in their row', () => {
      const placed = place({ words: [word(0, 8, 16, { span: 1, offset: -4 }), word(16, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[1].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.bottom).toBeCloseTo(23.9494, 9);
    });

    it('keeps a caption alone in the way where its own backup says stay, and does not move the row', () => {
      const placed = place({
        words: [word(0, 8, 18, { span: 1, offset: -4, fallback: 'stay' }), word(16, 8, 16, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[0].backup).toBe('stay');
      expect(placed.words[1].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.words[1].backup).toBeNull();
    });

    it('gives a caption whose word wrote only a backup the picture\'s offset', () => {
      const placed = place({
        offset: -4,
        words: [word(0, 8, 18, { span: 1 }), word(16, 8, 16, { span: 1, fallback: 'stay' })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.words[0].backup).toBe('push');
      expect(placed.words[1].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[1].backup).toBeNull();
    });

    it('gives a caption whose word wrote only an offset the picture\'s backup', () => {
      const placed = place({ fallback: 'stay', words: [word(0, 8, 18, { span: 1, offset: -4 })] });
      expect(placed.words[0].baseline).toBeCloseTo(19.2524, 9);
      expect(placed.words[0].backup).toBe('stay');
    });

    it('tests a caption placed alone on its own word and the words it counts', () => {
      const words = [word(0, 8, 16, { span: 2, offset: -4 }), word(16, 8, 18), word(32, 8, 18)];
      expect(place({ words }).words[0].backup).toBe('push');
      const alone = [word(0, 8, 16, { span: 1, offset: -4 }), word(16, 8, 18), word(32, 8, 18)];
      expect(place({ words: alone }).words[0].backup).toBeNull();
    });

    it('sizes the row of a caption placed alone from its own size', () => {
      const placed = place({ words: [word(0, 8, 16, { span: 1, offset: 0, size: 5 }), word(16, 8, 16, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(24.43, 9);
      expect(placed.words[1].baseline).toBeCloseTo(23.2524, 9);
      expect(placed.bottom).toBeCloseTo(25.455, 9);
    });

    it('takes the picture\'s size for a caption placed alone that wrote none', () => {
      const placed = place({ size: 5, words: [word(0, 8, 16, { span: 1, offset: 0 })] });
      expect(placed.words[0].baseline).toBeCloseTo(24.43, 9);
    });
  });

  describe('when a caption is centred', () => {
    it('centres it on its word', () => {
      const placed = place({ words: [word(0, 8, 16), word(16, 8, 16, { span: 1 })] });
      expect(placed.words[1].centre).toBe(20);
    });

    it('centres a counted caption between its first word\'s left and its last word\'s right', () => {
      const placed = place({ words: [word(2, 8, 16, { span: 2 }), word(18, 8, 16), word(34, 8, 16)] });
      expect(placed.words[0].centre).toBe(14);
    });

    it('centres a count that runs past the last word over the words that are there', () => {
      const placed = place({ words: [word(0, 8, 16), word(16, 8, 16, { span: 5 }), word(32, 8, 16)] });
      expect(placed.words[1].centre).toBe(28);
    });

    it('centres the whole-line caption on the line', () => {
      const placed = place({ lineCaption: true, line: { left: 3, right: 43 }, words: [word(3, 8, 16)] });
      expect(placed.line.centre).toBe(23);
    });
  });

  describe('when a push ends just clear of the lines', () => {
    it('moves the near edge to the lowest line of the words in the way', () => {
      const placed = place({ pushTarget: 'clear-of-lines', offset: -4, words: [word(0, 8, 18, { span: 1 })] });
      expect(placed.words[0].baseline).toBeCloseTo(21.2524, 9);
      expect(placed.words[0].backup).toBe('push');
    });

    it('moves the near edge to the highest line at the top', () => {
      const placed = place({
        pushTarget: 'clear-of-lines', position: 'top', offset: -4, words: [word(0, 2, 16, { span: 1 }), word(16, 3, 16, { span: 1 })],
      });
      expect(placed.words[0].baseline).toBeCloseTo(2 - 0.75 - 0.697, 9);
    });
  });

  // A band of four units and an offset of eight toward the symbols: the row
  // stands past the band's other edge, and the picture has to hold it there.
  describe('when an offset moves a row through the band and out at its other edge', () => {
    const NARROW = { top: 10, bottom: 14 };

    it('reaches above the band to the inner edge of a row at the bottom', () => {
      const placed = place({ band: NARROW, offset: -8, words: [word(0, 2, 4, { span: 1 })] });
      expect(placed.top).toBeCloseTo(6.75, 9);
      expect(placed.bottom).toBeCloseTo(9.9494, 9);
    });

    it('reaches below the band to the inner edge of a row at the top', () => {
      const placed = place({ band: NARROW, position: 'top', offset: -8, words: [word(0, 20, 22, { span: 1 })] });
      expect(placed.bottom).toBeCloseTo(17.25, 9);
      expect(placed.top).toBeCloseTo(14.0506, 9);
    });

    it('keeps the reach of the rows that stand on that side where they reach further', () => {
      const placed = place({
        band: NARROW, words: [word(0, 2, 4, { span: 1, offset: -8 }), word(16, 12, 13, { span: 1, position: 'top' })],
      });
      expect(placed.top).toBeCloseTo(6.0506, 9);
    });

    it('reaches past the rows that stand on that side where the row from the other side goes further', () => {
      const placed = place({
        band: NARROW,
        words: [word(0, 2, 4, { span: 1, offset: -12, fallback: 'stay' }), word(16, 12, 13, { span: 1, position: 'top' })],
      });
      expect(placed.top).toBeCloseTo(2.75, 9);
    });

    it('reaches as far as the furthest of two such rows', () => {
      const placed = place({
        band: NARROW, words: [word(0, 2, 4, { span: 1, offset: -8 }), word(16, 2, 4, { span: 1, offset: -10 })],
      });
      expect(placed.top).toBeCloseTo(4.75, 9);
    });

    it('has no reach at the other edge for a row that begins inside the band', () => {
      const placed = place({ band: NARROW, offset: -3, fallback: 'stay', words: [word(0, 2, 4, { span: 1 })] });
      expect(placed.top).toBeNull();
    });
  });
});
