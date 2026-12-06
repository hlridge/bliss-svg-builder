/**
 * A second, independent reading of a path for tests: every curve cut into
 * straight pieces, and the box of the points. Deliberately simple and slow,
 * and written apart from `src/lib/bliss-path-bounds.js`, so the two can be
 * compared: this one finds a curve's bulge by sampling it, the library by
 * solving for it.
 *
 * Reads only what the built-in letter outlines use: an absolute M, then
 * relative l, h, v, q, t and z. Anything else throws, so a new kind of
 * outline cannot pass through unmeasured.
 */

const POINTS_PER_CURVE = 64;

const numbersOf = (text) => (text.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);

/**
 * @param {string} d - Path data in the letter outlines' dialect.
 * @returns {Array<{x: number, y: number}>} Every point the outline passes.
 */
export function flattenLetterPath(d) {
  const points = [];
  let x = 0;
  let y = 0;
  let start = { x: 0, y: 0 };
  let control = null;
  for (const [, letter, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = numbersOf(rest);
    let nextControl = null;
    if (letter === 'M') {
      [x, y] = n;
      start = { x, y };
    } else if (letter === 'l' || letter === 'h' || letter === 'v') {
      points.push({ x, y });
      x += letter === 'v' ? 0 : n[0];
      y += letter === 'h' ? 0 : letter === 'v' ? n[0] : n[1];
      points.push({ x, y });
    } else if (letter === 'q' || letter === 't') {
      const from = { x, y };
      const mid = letter === 'q'
        ? { x: x + n[0], y: y + n[1] }
        : { x: 2 * x - (control ?? from).x, y: 2 * y - (control ?? from).y };
      const to = { x: x + n[n.length - 2], y: y + n[n.length - 1] };
      for (let i = 0; i <= POINTS_PER_CURVE; i += 1) {
        const t = i / POINTS_PER_CURVE;
        points.push({
          x: (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * mid.x + t * t * to.x,
          y: (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * mid.y + t * t * to.y,
        });
      }
      nextControl = mid;
      ({ x, y } = to);
    } else if (letter === 'z' || letter === 'Z') {
      points.push({ x, y }, { ...start });
      ({ x, y } = start);
    } else {
      throw new Error(`flattenLetterPath: a letter outline does not use "${letter}"`);
    }
    control = nextControl;
  }
  return points;
}

/**
 * @param {Array<{x: number, y: number}>} points
 * @returns {{minX: number, maxX: number, minY: number, maxY: number}}
 */
export function boxOfPoints(points) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/**
 * Every point of every filled path of a picture, in the order drawn. Two
 * pictures that draw the same letters give the same points however the
 * letters are shared out among path elements.
 *
 * @param {string} svg
 * @returns {Array<{x: number, y: number}>}
 */
export function filledPathPoints(svg) {
  return [...svg.matchAll(/<path stroke="none" fill="[^"]*" d="([^"]*)"/g)].flatMap(([, d]) => flattenLetterPath(d));
}

/**
 * The largest distance, along either axis, between two lists of points taken
 * pair by pair. Infinity when one list is longer than the other.
 *
 * @param {Array<{x: number, y: number}>} first
 * @param {Array<{x: number, y: number}>} second
 * @returns {number}
 */
export function furthestApart(first, second) {
  if (first.length !== second.length) return Infinity;
  return first.reduce((furthest, point, index) =>
    Math.max(furthest, Math.abs(point.x - second[index].x), Math.abs(point.y - second[index].y)), 0);
}
