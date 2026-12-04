import { describe, it, expect } from 'vitest';
import {
  CAPTION_DEFAULT_SIZE, CAPTION_DISTANCE, CAPTION_FLIP_OFFSET, CAPTION_PUSH_TARGET,
  CAPTION_ROW_ABOVE, CAPTION_ROW_BELOW, KEYWORD_OPTION_VALUES,
} from '../src/lib/bliss-constants.js';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins the five things about captions that are built with a proposed value
 * and need a decision before a release: each test fails until its decision is
 * recorded in `RULED` below, and afterwards holds the build to it. And one
 * rule of captions that was owed when a clip was taken out of the design,
 * which a release has to find built. The file runs in the `gates` project
 * only, which a release runs and the everyday loop does not.
 *
 * Covers:
 * - Gate 1: the size a caption is drawn at where none is written, and that a
 *   row of that size with its distance fits one zone of the grid.
 * - Gate 2: the distance before each row of captions.
 * - Gate 3: where a caption that is in the way of its symbols is pushed to.
 * - Gate 4: the words `caption-fallback` takes, and what the offset means
 *   for a caption that a flip has moved to the other side.
 * - Gate 5: how text drawn by the browser fares in Safari.
 * - A caption stands clear of a symbol that reaches past what a crop kept.
 *
 * Does NOT cover:
 * - What the caption options take and where they are kept, see
 *   `BlissSVGBuilder.caption-options.test.js`.
 * - That rule case by case, see `BlissSVGBuilder.caption-crop.test.js`.
 * - The values the build proposes, which the same file pins.
 */

// One field per gate, `null` until its decision is made. A decision is
// recorded by writing it here; where it differs from the build, the test
// stays red until the build follows it.
const RULED = {
  captionSize: 3.4,
  captionDistance: 0.75,
  pushTarget: 'band-edge',
  fallbackValues: ['push', 'stay', 'flip-push', 'flip-stay'],
  flipOffset: 'toward-symbols',
  // The word of an ordinary Safari window, on a Mac and in the iPhone and iPad
  // simulators (2026-12-04). A private window, and one with fingerprinting
  // protection, say 'self-test-refuses'.
  safari: 'works',
};

// The height of one zone of the grid, which a row of captions has to fit.
const ZONE_HEIGHT = 4;

describe('BlissSVGBuilder caption release gates', () => {
  describe('when a release is cut', () => {
    it('builds the default caption size that was decided, and a row of it fits one zone', () => {
      expect(RULED.captionSize, 'not ruled yet: gate 1').not.toBeNull();
      expect(CAPTION_DEFAULT_SIZE).toBe(RULED.captionSize);
      const row = (CAPTION_ROW_ABOVE + CAPTION_ROW_BELOW) * CAPTION_DEFAULT_SIZE;
      expect(row + CAPTION_DISTANCE).toBeLessThanOrEqual(ZONE_HEIGHT);
    });

    it('builds the distance before a row of captions that was decided', () => {
      expect(RULED.captionDistance, 'not ruled yet: gate 2').not.toBeNull();
      expect(CAPTION_DISTANCE).toBe(RULED.captionDistance);
    });

    it('pushes a caption in the way to where it was decided', () => {
      expect(RULED.pushTarget, 'not ruled yet: gate 3').not.toBeNull();
      expect(CAPTION_PUSH_TARGET).toBe(RULED.pushTarget);
    });

    it('takes the words for caption-fallback that were decided', () => {
      expect(RULED.fallbackValues, 'not ruled yet: gate 4').not.toBeNull();
      expect(KEYWORD_OPTION_VALUES.get('caption-fallback')).toEqual(RULED.fallbackValues);
    });

    it('counts the offset of a flipped caption the way that was decided', () => {
      expect(RULED.flipOffset, 'not ruled yet: gate 4, the offset through a flip').not.toBeNull();
      expect(CAPTION_FLIP_OFFSET).toBe(RULED.flipOffset);
    });

    it('has text drawn by the browser reported from Safari as working, or as refused by its own check', () => {
      expect(RULED.safari, 'not ruled yet: gate 5').not.toBeNull();
      expect(['works', 'self-test-refuses']).toContain(RULED.safari);
    });
  });

  describe('when a symbol reaches past what a crop kept, on the side of its caption', () => {
    it('stands the caption clear of the symbol', () => {
      // The crop keeps the band to 16 and the symbol reaches 18. A crop cuts
      // no ink on purpose, so the symbol is drawn whole where the caption
      // grows the picture, and the caption has to start after its lowest
      // point: the picture then ends at 22.6994. Placed from 16 the caption
      // would stand on the symbol, and the picture would end at 20.6994.
      const svg = new BlissSVGBuilder('[crop-bottom=4]||B604{hi}').svgCode;
      const [, top, , height] = svg.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
      expect(top + height, 'the caption is placed from the kept band, on the symbol').toBeCloseTo(22.6994, 3);
    });
  });
});
