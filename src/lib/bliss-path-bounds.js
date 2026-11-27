/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

// How many numbers each path command takes. An arc (A) is left out on
// purpose: its box needs the ellipse worked out first, and nothing that is
// measured here draws with one, so it is refused like an unknown command.
const ARGUMENT_COUNTS = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, S: 4, Z: 0 };

const TOKEN = /[\s,]*(?:([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|([A-Za-z]))/y;

/**
 * Splits a path into its commands, each with the numbers it takes. A command
 * followed by more numbers than it takes is that command again (after a move,
 * a line), as SVG reads it.
 */
const readCommands = (d) => {
  const commands = [];
  let command = null;
  TOKEN.lastIndex = 0;
  let position = 0;
  while (position < d.length) {
    TOKEN.lastIndex = position;
    const match = TOKEN.exec(d);
    if (match === null) {
      if (/^[\s,]*$/.test(d.slice(position))) break;
      throw new Error(`pathInkBounds(): cannot read the path at "${d.slice(position).replace(/^[\s,]+/, '').slice(0, 12)}"`);
    }
    position = TOKEN.lastIndex;
    if (match[2] !== undefined) {
      const letter = match[2];
      if (!Object.hasOwn(ARGUMENT_COUNTS, letter.toUpperCase())) {
        throw new Error(`pathInkBounds(): cannot measure a path with the command "${letter}"`);
      }
      if (command !== null && command.numbers.length !== ARGUMENT_COUNTS[command.letter.toUpperCase()]) {
        throw new Error(`pathInkBounds(): the command "${command.letter}" has too few numbers`);
      }
      command = { letter, numbers: [] };
      commands.push(command);
      continue;
    }
    if (command === null) throw new Error('pathInkBounds(): a path starts with a command, not a number');
    const count = ARGUMENT_COUNTS[command.letter.toUpperCase()];
    if (count === 0) throw new Error(`pathInkBounds(): the command "${command.letter}" takes no numbers`);
    if (command.numbers.length === count) {
      // More numbers than one command takes: the same command again, and a
      // line after a move.
      const repeated = command.letter === 'M' ? 'L' : command.letter === 'm' ? 'l' : command.letter;
      command = { letter: repeated, numbers: [] };
      commands.push(command);
    }
    command.numbers.push(Number(match[1]));
  }
  if (command !== null && command.numbers.length !== ARGUMENT_COUNTS[command.letter.toUpperCase()]) {
    throw new Error(`pathInkBounds(): the command "${command.letter}" has too few numbers`);
  }
  return commands;
};

const quadraticAt = (p0, p1, p2, t) => (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * p1 + t * t * p2;

const cubicAt = (p0, p1, p2, p3, t) =>
  (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3;

/**
 * The values a quadratic curve reaches where it turns round in one
 * coordinate: where its derivative is zero, strictly between its ends.
 */
const quadraticTurns = (p0, p1, p2) => {
  const denominator = p0 - 2 * p1 + p2;
  if (denominator === 0) return [];
  const t = (p0 - p1) / denominator;
  return t > 0 && t < 1 ? [quadraticAt(p0, p1, p2, t)] : [];
};

/**
 * The same for a cubic curve: the roots of its derivative, a quadratic in t
 * (or a line, where the cubic term cancels).
 */
const cubicTurns = (p0, p1, p2, p3) => {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const roots = [];
  if (a === 0) {
    if (b !== 0) roots.push(-c / b);
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const root = Math.sqrt(discriminant);
      roots.push((-b + root) / (2 * a), (-b - root) / (2 * a));
    }
  }
  return roots.filter((t) => t > 0 && t < 1).map((t) => cubicAt(p0, p1, p2, p3, t));
};

/**
 * The box a path's outline reaches, exact where a curve bulges past its end
 * points. Reads the commands M, L, H, V, Q, T, C, S and Z, absolute and
 * relative. A move that nothing is drawn from adds nothing.
 *
 * @param {string} d - The path data.
 * @returns {{minX: number, maxX: number, minY: number, maxY: number} | null}
 *   The box, or null for a path that draws nothing.
 * @throws {Error} For an arc, an unknown command or text that is not path data.
 */
export function pathInkBounds(d) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const reach = (x, y) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  // The control point the last curve ended with, which T and S mirror; null
  // after any command that is not a curve of the same degree.
  let lastQuadratic = null;
  let lastCubic = null;

  for (const { letter, numbers } of readCommands(String(d))) {
    const relative = letter !== letter.toUpperCase();
    const kind = letter.toUpperCase();
    const baseX = relative ? x : 0;
    const baseY = relative ? y : 0;
    let nextQuadratic = null;
    let nextCubic = null;

    if (kind === 'M') {
      x = baseX + numbers[0];
      y = baseY + numbers[1];
      startX = x;
      startY = y;
    } else if (kind === 'Z') {
      reach(x, y);
      reach(startX, startY);
      x = startX;
      y = startY;
    } else if (kind === 'L' || kind === 'H' || kind === 'V') {
      const endX = kind === 'V' ? x : baseX + numbers[0];
      const endY = kind === 'H' ? y : kind === 'V' ? baseY + numbers[0] : baseY + numbers[1];
      reach(x, y);
      reach(endX, endY);
      x = endX;
      y = endY;
    } else if (kind === 'Q' || kind === 'T') {
      const mirrored = lastQuadratic ?? { x, y };
      const controlX = kind === 'Q' ? baseX + numbers[0] : 2 * x - mirrored.x;
      const controlY = kind === 'Q' ? baseY + numbers[1] : 2 * y - mirrored.y;
      const endX = baseX + numbers[numbers.length - 2];
      const endY = baseY + numbers[numbers.length - 1];
      reach(x, y);
      reach(endX, endY);
      for (const turnX of quadraticTurns(x, controlX, endX)) reach(turnX, y);
      for (const turnY of quadraticTurns(y, controlY, endY)) reach(x, turnY);
      nextQuadratic = { x: controlX, y: controlY };
      x = endX;
      y = endY;
    } else {
      const mirrored = lastCubic ?? { x, y };
      const firstX = kind === 'C' ? baseX + numbers[0] : 2 * x - mirrored.x;
      const firstY = kind === 'C' ? baseY + numbers[1] : 2 * y - mirrored.y;
      const secondX = baseX + numbers[numbers.length - 4];
      const secondY = baseY + numbers[numbers.length - 3];
      const endX = baseX + numbers[numbers.length - 2];
      const endY = baseY + numbers[numbers.length - 1];
      reach(x, y);
      reach(endX, endY);
      for (const turnX of cubicTurns(x, firstX, secondX, endX)) reach(turnX, y);
      for (const turnY of cubicTurns(y, firstY, secondY, endY)) reach(x, turnY);
      nextCubic = { x: secondX, y: secondY };
      x = endX;
      y = endY;
    }
    lastQuadratic = nextQuadratic;
    lastCubic = nextCubic;
  }

  return minX === Infinity ? null : { minX, maxX, minY, maxY };
}

const writeNumber = (value) => parseFloat(value.toFixed(4));

/**
 * The same outline scaled, then moved: every number times `scale`, and every
 * absolute position moved by (dx, dy) after that. A relative step is a
 * distance, so it is scaled and not moved. Numbers are written with four
 * decimals, the precision the builder writes its own paths with, and each
 * step is written from where the written path stands, so every point lands
 * within half of the last decimal however many steps lead to it.
 *
 * @param {string} d - The path data; the commands `pathInkBounds` reads.
 * @param {number} scale
 * @param {number} dx
 * @param {number} dy
 * @returns {string} The new path data.
 * @throws {Error} Where `pathInkBounds` throws.
 */
export function transformPath(d, scale, dx, dy) {
  let moved = '';
  // Where the outline stands, and where the numbers written so far put it.
  let exact = { x: 0, y: 0 };
  let written = { x: 0, y: 0 };
  let exactStart = exact;
  let writtenStart = written;
  readCommands(String(d)).forEach(({ letter, numbers }, index) => {
    // A relative move that opens a path starts from 0,0: an absolute one.
    const command = index === 0 && letter === 'm' ? 'M' : letter;
    const kind = command.toUpperCase();
    const relative = command !== kind;
    const nextExact = { ...exact };
    const nextWritten = { ...written };
    const numbersWritten = numbers.map((value, position) => {
      const axis = kind === 'V' || (kind !== 'H' && position % 2 === 1) ? 'y' : 'x';
      const target = relative ? exact[axis] + value * scale : value * scale + (axis === 'y' ? dy : dx);
      const number = writeNumber(relative ? target - written[axis] : target);
      nextExact[axis] = target;
      nextWritten[axis] = relative ? written[axis] + number : number;
      return number;
    });
    moved += command + numbersWritten.join(',');
    exact = kind === 'Z' ? exactStart : nextExact;
    written = kind === 'Z' ? writtenStart : nextWritten;
    if (kind === 'M') {
      exactStart = exact;
      writtenStart = written;
    }
  });
  return moved;
}
