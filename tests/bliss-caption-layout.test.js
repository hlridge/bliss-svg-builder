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
 * - The offset, the test for symbols in the way (on geometry inside the kept
 *   band only), and the two backups, `push` and `stay`.
 * - One decision for every caption that takes the picture's values; the
 *   whole-line caption in the row beyond the word captions.
 * - A caption whose word wrote an offset or a backup: placed alone.
 * - A word's own side and size; the outer edge of each side's stack.
 * - Where a caption is centred: on its word, its counted words, the line.
 * - The second reading of where a push ends (`clear-of-lines`).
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

  describe('when a crop moves the band', () => {
    it('counts the rows from the band that was kept', () => {
      const band = { top: 4, bottom: 20 };
      const dotted = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 16 }, { minY: 4, maxY: 6 }], caption: { span: 1 } };
      expect(place({ band, words: [dotted] }).words[0].baseline).toBeCloseTo(23.2524, 9);
      expect(place({ band, position: 'top', words: [dotted] }).words[0].baseline).toBeCloseTo(2.553, 9);
    });

    it('leaves out a part that lies wholly outside the band', () => {
      const band = { top: 6, bottom: 20 };
      const dotted = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 16 }, { minY: 4, maxY: 6 }], caption: { span: 1 } };
      const placed = place({ band, position: 'top', offset: -1, words: [dotted] });
      expect(placed.words[0].backup).toBeNull();
      expect(placed.words[0].baseline).toBeCloseTo(7 - 0.75 - 0.697, 9);
    });

    it('cuts a part that crosses the edge of the band to the band', () => {
      const band = { top: 6, bottom: 20 };
      const crossing = { left: 0, right: 8, boxes: [{ minY: 4, maxY: 16 }], caption: { span: 1 } };
      const placed = place({ band, position: 'top', offset: 0, words: [crossing] });
      expect(placed.words[0].backup).toBeNull();
      expect(place({ band, position: 'top', offset: -1, words: [crossing] }).words[0].backup).toBe('push');
    });

    it('cuts a part that crosses the bottom edge of the band to the band', () => {
      const band = { top: 0, bottom: 16 };
      const crossing = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 18 }], caption: { span: 1 } };
      expect(place({ band, offset: 0, words: [crossing] }).words[0].backup).toBeNull();
      expect(place({ band, offset: -1, words: [crossing] }).words[0].backup).toBe('push');
    });

    it('leaves out a part wholly under the band at the bottom', () => {
      const band = { top: 0, bottom: 16 };
      const tailed = { left: 0, right: 8, boxes: [{ minY: 8, maxY: 14 }, { minY: 16, maxY: 18 }], caption: { span: 1 } };
      expect(place({ band, offset: -2, words: [tailed] }).words[0].backup).toBeNull();
    });

    it('counts a line that lies exactly on the edge of the band', () => {
      const band = { top: 0, bottom: 16 };
      const based = { left: 0, right: 8, boxes: [{ minY: 16, maxY: 16 }], caption: { span: 1 } };
      expect(place({ band, offset: -2, words: [based] }).words[0].backup).toBe('push');
    });

    it('never finds a word with nothing inside the band in the way', () => {
      const band = { top: 0, bottom: 4 };
      expect(place({ band, offset: -4, words: [word(0, 8, 16, { span: 1 })] }).words[0].backup).toBeNull();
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
});
