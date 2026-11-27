import { describe, it, expect } from 'vitest';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';
import { alphabetData, textOnlyLetterShapes } from '../src/external-font-data/liberation-sans-svg-path-data.js';
import { flattenLetterPath, boxOfPoints } from './utils/flatten-path.js';

/**
 * Pins `pathInkBounds`: the box a path's outline reaches, exact where a curve
 * bulges past its end points, for the commands M, L, H, V, Q, T, C, S and Z.
 *
 * Covers:
 * - Straight outlines (lines, horizontals, verticals, a closed path).
 * - A quadratic and a cubic whose extreme lies between its ends, and one
 *   whose extreme does not.
 * - T and S mirroring the control point of the curve before them, and not
 *   mirroring across a command of another kind.
 * - Relative commands, repeated commands, a line implied after a move, the
 *   number spellings SVG allows.
 * - A path that draws nothing, and a move nothing is drawn from.
 * - Refusals: an arc, an unknown command, a command short of numbers, text
 *   that is not path data.
 * - Every built-in letter outline against an independent flattening of it.
 *
 * Does NOT cover:
 * - Arcs (refused on purpose).
 * - The line width of a stroked path: the box is of the outline alone.
 * - How a run of text uses the box, see `bliss-text-run.test.js`.
 */

const LETTERS = Object.values({ ...alphabetData, ...textOnlyLetterShapes })
  .map((shape) => [shape.char, shape.getPath()])
  .filter(([, d]) => d !== '');

describe('pathInkBounds', () => {
  describe('when the outline is straight', () => {
    it('measures a rectangle drawn with lines', () => {
      expect(pathInkBounds('M1,2L5,2L5,10L1,10Z')).toEqual({ minX: 1, maxX: 5, minY: 2, maxY: 10 });
    });

    it('measures horizontals and verticals', () => {
      expect(pathInkBounds('M1,2H5V10H-3V2')).toEqual({ minX: -3, maxX: 5, minY: 2, maxY: 10 });
    });

    it('reads h and v from the point reached, and H and V from the origin', () => {
      expect(pathInkBounds('M10,10h2v3')).toEqual({ minX: 10, maxX: 12, minY: 10, maxY: 13 });
      expect(pathInkBounds('M10,10H2V3')).toEqual({ minX: 2, maxX: 10, minY: 3, maxY: 10 });
    });

    it('goes back to the start of the subpath at Z', () => {
      // the line after Z starts at 0,0 again, so it reaches x 0 to 1, not 4 to 5
      expect(pathInkBounds('M0,0L4,0L4,4Zl1,9')).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 9 });
    });

    it('starts a new subpath where a second move puts it', () => {
      expect(pathInkBounds('M0,0L1,1M10,10L11,12Z')).toEqual({ minX: 0, maxX: 11, minY: 0, maxY: 12 });
    });
  });

  describe('when a curve bulges past its ends', () => {
    it('finds the extreme of a quadratic between its ends', () => {
      // from 0,0 to 4,0 through the control point 2,4: the curve peaks at y 2
      expect(pathInkBounds('M0,0Q2,4 4,0')).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 2 });
    });

    it('finds the extreme of a quadratic in x', () => {
      expect(pathInkBounds('M0,0Q4,2 0,4')).toEqual({ minX: 0, maxX: 2, minY: 0, maxY: 4 });
    });

    it('keeps to the ends of a quadratic that does not turn round', () => {
      expect(pathInkBounds('M0,0Q1,1 4,4')).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 4 });
    });

    it('does not take the control point for the extreme', () => {
      // the control point is at y 100; the curve itself reaches y 50
      expect(pathInkBounds('M0,0Q5,100 10,0').maxY).toBe(50);
    });

    it('finds both extremes of a cubic', () => {
      // an S-shaped cubic: it dips below its start and rises above its end.
      // y'(t) = 0 at 8t^2 - 8t + 1 = 0, t = 1/2 -+ sqrt(2)/4, y = 3 -+ 3 sqrt(2)
      const box = pathInkBounds('M0,0C0,-6 6,12 6,6');
      expect(box.minX).toBe(0);
      expect(box.maxX).toBe(6);
      expect(box.minY).toBeCloseTo(3 - 3 * Math.SQRT2, 10);
      expect(box.maxY).toBeCloseTo(3 + 3 * Math.SQRT2, 10);
    });

    it('finds the extreme of a cubic whose cubic term cancels', () => {
      // control points at thirds of a parabola: the derivative is a line in t
      expect(pathInkBounds('M0,0C1,2 2,2 3,0').maxY).toBeCloseTo(1.5, 10);
    });

    it('keeps to the ends of a cubic that does not turn round', () => {
      expect(pathInkBounds('M0,0C1,1 2,2 3,3')).toEqual({ minX: 0, maxX: 3, minY: 0, maxY: 3 });
    });

    it('finds the extreme of a cubic in x', () => {
      // x runs 0, 4, 4, 0: it peaks half way, at 3/4 of the control points' 4
      expect(pathInkBounds('M0,0C4,1 4,3 0,4')).toEqual({ minX: 0, maxX: 3, minY: 0, maxY: 4 });
    });

    it('keeps to the ends of a cubic that turns round only beyond them', () => {
      // pins the 0 < t < 1 filter: y'(t) is zero at t = -1 and t = -2 only,
      // where the curve carried on backwards would dip to -2.5
      expect(pathInkBounds('M0,0C0,2 0,5.5 0,11.5')).toEqual({ minX: 0, maxX: 0, minY: 0, maxY: 11.5 });
    });
  });

  describe('when a curve mirrors the one before it', () => {
    it('mirrors the control point of a quadratic for T', () => {
      // the first curve peaks at y 2; its mirror image dips to y -2
      expect(pathInkBounds('M0,0Q2,4 4,0T8,0')).toEqual({ minX: 0, maxX: 8, minY: -2, maxY: 2 });
    });

    it('carries the mirrored point on through a run of T', () => {
      expect(pathInkBounds('M0,0Q2,4 4,0T8,0T12,0')).toEqual({ minX: 0, maxX: 12, minY: -2, maxY: 2 });
    });

    it('draws T as a line when no quadratic comes before it', () => {
      expect(pathInkBounds('M0,0T4,4')).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 4 });
      expect(pathInkBounds('M0,0Q2,4 4,0L5,0T9,0')).toEqual({ minX: 0, maxX: 9, minY: 0, maxY: 2 });
    });

    it('does not mirror a cubic for T', () => {
      expect(pathInkBounds('M0,0C1,4 3,4 4,0T8,0').minY).toBe(0);
    });

    it('mirrors the second control point of a cubic for S', () => {
      // twin of M0,0C0,4 4,4 4,0C4,-4 8,-4 8,0
      expect(pathInkBounds('M0,0C0,4 4,4 4,0S8,-4 8,0')).toEqual(pathInkBounds('M0,0C0,4 4,4 4,0C4,-4 8,-4 8,0'));
      expect(pathInkBounds('M0,0C0,4 4,4 4,0S8,-4 8,0')).toEqual({ minX: 0, maxX: 8, minY: -3, maxY: 3 });
    });

    it('starts S from the point reached when no cubic comes before it', () => {
      expect(pathInkBounds('M0,0S4,4 4,0')).toEqual(pathInkBounds('M0,0C0,0 4,4 4,0'));
      expect(pathInkBounds('M0,0Q2,4 4,0S8,-4 8,0')).toEqual(pathInkBounds('M0,0Q2,4 4,0C4,0 8,-4 8,0'));
    });

    it('does not mirror a cubic across a line for S', () => {
      // mirrored, the curve after the line would start downwards and dip further
      expect(pathInkBounds('M0,0C0,4 4,4 4,0L5,0S9,-4 9,0')).toEqual(pathInkBounds('M0,0C0,4 4,4 4,0L5,0C5,0 9,-4 9,0'));
      expect(pathInkBounds('M0,0C0,4 4,4 4,0L5,0S9,-4 9,0')).not.toEqual(pathInkBounds('M0,0C0,4 4,4 4,0L5,0C6,-4 9,-4 9,0'));
    });

    it('does not mirror a quadratic for S', () => {
      expect(pathInkBounds('M0,0Q2,4 4,0S8,4 8,0').minY).toBe(0);
    });
  });

  describe('when the path is written in relative commands', () => {
    it.each([
      ['M1,2l4,0l0,8l-4,0z', 'M1,2L5,2L5,10L1,10Z'],
      ['M1,2h4v8h-4z', 'M1,2H5V10H1Z'],
      ['M0,0q2,4 4,0t4,0', 'M0,0Q2,4 4,0T8,0'],
      ['M2,3c0,4 4,4 4,0s4,-4 4,0', 'M2,3C2,7 6,7 6,3S10,-1 10,3'],
      ['m1,2l4,0m2,2l1,1', 'M1,2L5,2M7,4L8,5'],
    ])('measures %s as its absolute twin %s', (relative, absolute) => {
      expect(pathInkBounds(relative)).toEqual(pathInkBounds(absolute));
    });

    it('measures a relative path away from the origin', () => {
      expect(pathInkBounds('M10,10q2,4 4,0')).toEqual({ minX: 10, maxX: 14, minY: 10, maxY: 12 });
    });
  });

  describe('when a command is given more numbers than it takes', () => {
    it('reads the numbers after a move as lines', () => {
      expect(pathInkBounds('M0,0 4,0 4,3')).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 3 });
      expect(pathInkBounds('m1,1 4,0 0,3')).toEqual({ minX: 1, maxX: 5, minY: 1, maxY: 4 });
    });

    it('repeats any other command', () => {
      expect(pathInkBounds('M0,0L4,0 4,3')).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 3 });
      expect(pathInkBounds('M0,0q2,4 4,0 2,-4 4,0')).toEqual({ minX: 0, maxX: 8, minY: -2, maxY: 2 });
    });
  });

  describe('when numbers are written the ways SVG allows', () => {
    it.each([
      ['M0 0L4 3'], ['M0,0 L4,3'], ['M 0 , 0 L 4 , 3 '], ['M0,0L4.0,3.'], ['M0,0L+4,3'],
      ['M0,0L4e0,3E0'], ['M0,0L40e-1,.3e1'], ['M-0-0L4,3'], ['\n M0,0\n L4,3\n'],
    ])('reads %j', (d) => {
      expect(pathInkBounds(d)).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 3 });
    });

    it('splits numbers that run together', () => {
      expect(pathInkBounds('M0,0L.5.5-1-1')).toEqual({ minX: -1, maxX: 0.5, minY: -1, maxY: 0.5 });
    });
  });

  describe('when the path draws nothing', () => {
    it.each([[''], ['  '], ['M3,4'], ['M3,4M5,6']])('answers null for %j', (d) => {
      expect(pathInkBounds(d)).toBeNull();
    });

    it('leaves out a move that nothing is drawn from', () => {
      expect(pathInkBounds('M-50,-50M0,0L4,3M90,90')).toEqual({ minX: 0, maxX: 4, minY: 0, maxY: 3 });
    });

    it('counts a point closed onto itself', () => {
      expect(pathInkBounds('M3,4Z')).toEqual({ minX: 3, maxX: 3, minY: 4, maxY: 4 });
    });
  });

  describe('when the path cannot be measured', () => {
    it.each([
      ['M0,0A4,4 0 0,1 8,0', 'cannot measure a path with the command "A"'],
      ['M0,0a4,4 0 0,1 8,0', 'cannot measure a path with the command "a"'],
      ['M0,0X4,4', 'cannot measure a path with the command "X"'],
      ['M0,0L4', 'the command "L" has too few numbers'],
      ['M0,0L4Z', 'the command "L" has too few numbers'],
      ['M0,0Q1,1 2', 'the command "Q" has too few numbers'],
      ['M0,0Z4', 'the command "Z" takes no numbers'],
      ['4,4L0,0', 'a path starts with a command, not a number'],
      ['M0,0L4,#', 'cannot read the path at "#"'],
    ])('refuses %j', (d, reason) => {
      expect(() => pathInkBounds(d)).toThrow(`pathInkBounds(): ${reason}`);
    });
  });

  describe('when measuring the built-in letter outlines', () => {
    it('has an outline for every letter but the space', () => {
      expect(LETTERS).toHaveLength(273);
    });

    it.each(LETTERS)('agrees with the flattened outline of %j', (char, d) => {
      const solved = pathInkBounds(d);
      const sampled = boxOfPoints(flattenLetterPath(d));
      for (const edge of ['minX', 'maxX', 'minY', 'maxY']) {
        expect(Math.abs(solved[edge] - sampled[edge]), `${char} ${edge}`).toBeLessThan(0.001);
      }
      // a sampled curve can only fall short of its true extreme, never pass it
      expect(solved.minX).toBeLessThanOrEqual(sampled.minX + 1e-9);
      expect(solved.maxX).toBeGreaterThanOrEqual(sampled.maxX - 1e-9);
      expect(solved.minY).toBeLessThanOrEqual(sampled.minY + 1e-9);
      expect(solved.maxY).toBeGreaterThanOrEqual(sampled.maxY - 1e-9);
    });
  });
});
