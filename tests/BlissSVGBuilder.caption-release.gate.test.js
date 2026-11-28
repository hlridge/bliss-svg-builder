import { describe, it, expect } from 'vitest';
import {
  CAPTION_DEFAULT_SIZE, CAPTION_DISTANCE, CAPTION_PUSH_TARGET,
  CAPTION_ROW_ABOVE, CAPTION_ROW_BELOW, KEYWORD_OPTION_VALUES,
} from '../src/lib/bliss-constants.js';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins the five things about captions that are built with a proposed value
 * and need a decision before a release: each test fails until its decision is
 * recorded in `RULED` below, and afterwards holds the build to it. And one
 * rule of captions that is not built yet, which fails until it is. The file
 * runs in the `gates` project only, which a release runs and the everyday
 * loop does not.
 *
 * Covers:
 * - Gate 1: the size a caption is drawn at where none is written, and that a
 *   row of that size with its distance fits one zone of the grid.
 * - Gate 2: the distance before each row of captions.
 * - Gate 3: where a caption that is in the way of its symbols is pushed to.
 * - Gate 4: the words `caption-fallback` takes.
 * - Gate 5: how text drawn by the browser fares in Safari.
 * - Owed: a symbol a crop cut stays cut where a caption grows the picture.
 *
 * Does NOT cover:
 * - What the caption options take and where they are kept, see
 *   `BlissSVGBuilder.caption-options.test.js`.
 * - The values the build proposes, which the same file pins.
 */

// One field per gate, `null` until its decision is made. A decision is
// recorded by writing it here; where it differs from the build, the test
// stays red until the build follows it.
const RULED = {
  captionSize: null,
  captionDistance: null,
  pushTarget: null,
  fallbackValues: null,
  safari: null,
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

    it('has text drawn by the browser reported from Safari as working, or as refused by its own check', () => {
      expect(RULED.safari, 'not ruled yet: gate 5').not.toBeNull();
      expect(['works', 'self-test-refuses']).toContain(RULED.safari);
    });
  });

  describe('when a caption grows the picture past what a crop kept', () => {
    it('keeps a symbol cut where the picture\'s edge cut it without the caption', () => {
      // The symbol reaches 18 and the crop keeps the band to 16, so with no
      // caption the picture ends at 16.75 and what lies below is not seen.
      // The caption's row grows the picture to 20.7, and nothing cuts the
      // symbol there yet: it shows through the caption.
      const svg = new BlissSVGBuilder('[crop-bottom=4]||B604{hi}').svgCode;
      expect(svg, 'not built yet: the symbols are cut at the kept band and its margin').toMatch(/clip/);
    });
  });
});
