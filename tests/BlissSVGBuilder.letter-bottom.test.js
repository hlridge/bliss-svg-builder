import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { alphabetData, textOnlyLetterShapes } from '../src/external-font-data/liberation-sans-svg-path-data.js';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';
import { descendsBelowTextBaseline } from '../src/lib/bliss-constants.js';

/**
 * Pins the bottom a letter reports: the earthline (16) for every letter that
 * does not descend, whatever its outline's own lowest point, and the
 * outline's own bottom for one that does.
 *
 * Covers:
 * - Outlined letters whose outline overshoots or stops short of the earthline
 *   by a few hundredths (a, K, t, Å) reporting 16, alone and in a run.
 * - The letter-built characters B118 and B972 reporting 16.
 * - A descending letter (g, Q) keeping its own bottom, and an accented or
 *   Cyrillic letter that descends (ç, ą, у) reporting its outline's.
 * - The bottom stored for every built-in letter agreeing with its outline on
 *   whether the letter descends, and on how far.
 * - The picture's box under an automatic bottom crop following the reported
 *   bottom, and the box without one not moving.
 *
 * Does NOT cover:
 * - The top a letter reports (11), see `BlissSVGBuilder.crop.test.js`.
 * - The bottom an inline text reports, see
 *   `BlissSVGBuilder.inline-text.test.js`.
 */

const charBottoms = (input) =>
  new BlissSVGBuilder(input).groups.flatMap((group) => group.children).map((char) => char.bounds.maxY);

const pictureBottom = (input) => new BlissSVGBuilder(input).composition.effectiveBounds.maxY;

const SHAPES = Object.values({ ...alphabetData, ...textOnlyLetterShapes }).filter((shape) => shape.getPath() !== '');

const viewBox = (input) => new BlissSVGBuilder(input).svgCode.match(/viewBox="([^"]*)"/)[1];

describe('BlissSVGBuilder letter bottom', () => {
  describe('when no letter descends', () => {
    it.each([
      ['Xa'], ['Xt'], ['XÅ'], ['XKarl'], ['B118'], ['B972'], ['B118/B972'], ['B118;B81'],
    ])('reports the earthline as the bottom of %s', (input) => {
      expect(pictureBottom(input)).toBe(16);
    });

    it('reports the earthline for every letter of XKarl', () => {
      expect(charBottoms('XKarl')).toEqual([16, 16, 16, 16]);
    });
  });

  describe('when a letter descends', () => {
    it.each([
      ['Xg', 17.18], ['Xj', 17.18], ['Xp', 17.18], ['Xq', 17.18], ['Xy', 17.18], ['XQ', 17.08],
    ])('keeps the outline bottom of %s (%f)', (input, bottom) => {
      expect(pictureBottom(input)).toBe(bottom);
    });

    it('reports each letter of Xag by itself', () => {
      expect(charBottoms('Xag')).toEqual([16, 17.18]);
    });

    it.each([
      ['Xç', 17.22], ['XÇ', 17.22], ['Xý', 17.19], ['Xą', 17.2], ['Xу', 17.19], ['XЩ', 17.15], ['Xø', 16.11], ['XØ', 16.15],
    ])('reports the outline bottom of %s (%f), an accented or Cyrillic letter that descends', (input, bottom) => {
      expect(pictureBottom(input)).toBe(bottom);
    });

    it('keeps the cedilla inside the box of [crop=auto]||Xç', () => {
      expect(viewBox('[crop=auto]||Xç')).toBe('-0.75 10.25 3.6124 7.72');
    });
  });

  describe('when comparing the stored bottoms with the outlines', () => {
    it('measures a descending letter in the data', () => {
      expect(SHAPES.filter((shape) => descendsBelowTextBaseline(shape.height)).length).toBeGreaterThan(40);
    });

    it.each(SHAPES.map((shape) => [shape.char, shape]))('stores for %j whether its outline descends', (char, shape) => {
      const outlineBottom = pathInkBounds(shape.getPath()).maxY;
      expect(descendsBelowTextBaseline(shape.height)).toBe(descendsBelowTextBaseline(outlineBottom));
    });

    it.each(SHAPES.filter((shape) => descendsBelowTextBaseline(shape.height)).map((shape) => [shape.char, shape]))(
      'stores the outline bottom of the descending %j within a hundredth', (char, shape) => {
        expect(Math.abs(shape.height - pathInkBounds(shape.getPath()).maxY)).toBeLessThan(0.01);
      });
  });

  describe('when the bottom is cropped automatically', () => {
    it.each([
      ['[crop=auto]||Xa', '-0.75 10.25 3.9354 6.5'],
      ['[crop=auto]||XKarl', '-0.75 10.25 11.0742 6.5'],
      ['[crop=auto]||B118', '-0.75 10.25 10.0831 6.5'],
      ['[crop-bottom=auto]||Xa', '-0.75 -0.75 3.9354 17.5'],
      ['[crop-bottom=auto]||B972', '-0.75 -0.75 12.6365 17.5'],
    ])('ends the box of %s at the earthline', (input, box) => {
      expect(viewBox(input)).toBe(box);
    });

    it.each([
      ['[crop=auto]||Xg', '-0.75 10.25 3.9354 7.68'],
      ['[crop=auto]||XQ', '-0.75 10.25 5.2107 7.58'],
    ])('ends the box of %s at the descender', (input, box) => {
      expect(viewBox(input)).toBe(box);
    });
  });

  describe('when the bottom is not cropped', () => {
    it.each([
      ['Xa', '-0.75 -0.75 3.9354 21.5'],
      ['XKarl', '-0.75 -0.75 11.0742 21.5'],
      ['B118', '-0.75 -0.75 10.0831 21.5'],
      ['B972', '-0.75 -0.75 12.6365 21.5'],
      ['Xg', '-0.75 -0.75 3.9354 21.5'],
    ])('leaves the box of %s where it was', (input, box) => {
      expect(viewBox(input)).toBe(box);
    });
  });
});
