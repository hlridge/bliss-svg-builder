/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import {
  CAPTION_DISTANCE, CAPTION_PUSH_TARGET, CAPTION_ROW_ABOVE, CAPTION_ROW_BELOW,
} from './bliss-constants.js';

// Two heights are compared at the precision a picture is written in, so a
// difference no picture could show never moves a caption.
const written = (num) => parseFloat(num.toFixed(4));

// What a word shows inside the band: each part's box cut to the band, a part
// that lies wholly outside it left out. A part that only touches the edge from
// outside is outside; a line exactly on the edge is inside. Null where nothing
// of the word is left.
const insideBand = ({ boxes }, { top, bottom }) => {
  const kept = boxes.filter(({ minY, maxY }) =>
    !(maxY <= top && minY < top) && !(minY >= bottom && maxY > bottom));
  if (kept.length === 0) return null;
  return {
    highest: Math.max(top, Math.min(...kept.map((box) => box.minY))),
    lowest: Math.min(bottom, Math.max(...kept.map((box) => box.maxY))),
  };
};

// The two sides a caption can stand on. `out` is the direction away from the
// symbols; `reach` is how far a word comes toward that side.
const SIDES = {
  bottom: { out: 1, edge: (band) => band.bottom, reach: (extent) => extent.lowest },
  top: { out: -1, edge: (band) => band.top, reach: (extent) => extent.highest },
};

/**
 * Places the captions of one line: the baseline and the centre of each, and
 * how far the stack of rows reaches on each side.
 *
 * A row stands a fixed distance beyond its near edge and is sized from the
 * caption size alone. The near edge is the edge of the kept band moved by the
 * offset (negative is toward the symbols). Where a word that carries the
 * caption reaches past the near edge, the backup acts: `push` moves the near
 * edge back out, `stay` leaves it. Every caption that takes the picture's
 * offset and backup shares one row and one decision on its side; a caption
 * whose word wrote either is placed alone. The whole-line caption takes the
 * row beyond every word caption on the picture's side.
 *
 * @param {object} input
 * @param {{top: number, bottom: number}} input.band - What the crop kept.
 * @param {'bottom'|'top'} input.position - The picture's side.
 * @param {number} input.offset - The picture's offset.
 * @param {'push'|'stay'} input.fallback - The picture's backup.
 * @param {number} input.size - The picture's caption size.
 * @param {Array<{left: number, right: number,
 *   boxes: Array<{minY: number, maxY: number}>,
 *   caption?: {span: number, size?: number, position?: 'bottom'|'top',
 *     offset?: number, fallback?: 'push'|'stay'}}>} input.words
 *   The words of the line in order. `left` and `right`: the stretch a caption
 *   is centred on. `boxes`: the box of each part. `caption`: present where the
 *   word's caption is drawn, with the count of words it is written for and
 *   whichever values the word wrote itself.
 * @param {{left: number, right: number}} input.line - The stretch of the line.
 * @param {boolean} [input.lineCaption] - Whether the whole line has a caption.
 * @param {'band-edge'|'clear-of-lines'} [input.pushTarget] - Where a push
 *   ends: at the edge of the band, or at the line that was in the way.
 * @returns {{
 *   words: Array<{baseline: number, centre: number, backup: 'push'|'stay'|null}|null>,
 *   line: {baseline: number, centre: number, backup: 'push'|'stay'|null}|null,
 *   top: number|null, bottom: number|null
 * }} One entry for each word, null where it has no caption. `backup`: the
 *   backup that acted, null where nothing was in the way. `top` and `bottom`:
 *   the outer edge of the rows on that side, null where it has none.
 */
export function placeCaptions(input) {
  const { band, words, line, lineCaption = false, pushTarget = CAPTION_PUSH_TARGET } = input;
  const extents = words.map((word) => insideBand(word, band));
  const reachOf = (index) => words.slice(index, index + words[index].caption.span).map((_, step) => index + step);
  const placed = { words: words.map(() => null), line: null, top: null, bottom: null };

  for (const [name, side] of Object.entries(SIDES)) {
    const edge = side.edge(band);
    // Where the rows start for the words at `indexes`, and which backup acted.
    const decide = (offset, fallback, indexes) => {
      const near = edge + side.out * offset;
      const reaches = indexes.filter((index) => extents[index] !== null).map((index) => side.reach(extents[index]));
      const inTheWay = reaches.filter((reach) => side.out * (written(reach) - written(near)) > 0);
      if (inTheWay.length === 0) return { near, backup: null };
      if (fallback !== 'push') return { near, backup: 'stay' };
      const furthest = side.out * Math.max(...inTheWay.map((reach) => side.out * reach));
      return { near: pushTarget === 'clear-of-lines' ? furthest : edge, backup: 'push' };
    };
    const row = (near, size) => {
      const inner = side.out > 0 ? CAPTION_ROW_ABOVE : CAPTION_ROW_BELOW;
      const baseline = near + side.out * (CAPTION_DISTANCE + inner * size);
      return { baseline, outer: near + side.out * (CAPTION_DISTANCE + (CAPTION_ROW_ABOVE + CAPTION_ROW_BELOW) * size) };
    };
    const centreOf = (index) => {
      const reach = reachOf(index);
      return (words[index].left + words[reach[reach.length - 1]].right) / 2;
    };
    const outers = [];

    const here = words.map((word, index) => index)
      .filter((index) => words[index].caption && (words[index].caption.position ?? input.position) === name);
    const isAlone = (index) => words[index].caption.offset !== undefined || words[index].caption.fallback !== undefined;
    const shared = here.filter((index) => !isAlone(index));
    const lineHere = lineCaption && input.position === name;

    for (const index of here.filter(isAlone)) {
      const { offset = input.offset, fallback = input.fallback, size = input.size } = words[index].caption;
      const { near, backup } = decide(offset, fallback, reachOf(index));
      const { baseline, outer } = row(near, size);
      placed.words[index] = { baseline, centre: centreOf(index), backup };
      outers.push(outer);
    }

    if (shared.length > 0 || lineHere) {
      const counted = lineHere ? words.map((word, index) => index) : shared.flatMap(reachOf);
      const { near, backup } = decide(input.offset, input.fallback, counted);
      let start = near;
      if (shared.length > 0) {
        const { baseline, outer } = row(near, Math.max(...shared.map((index) => words[index].caption.size ?? input.size)));
        for (const index of shared) placed.words[index] = { baseline, centre: centreOf(index), backup };
        outers.push(outer);
        start = outer;
      }
      if (lineHere) {
        const beyond = side.out * Math.max(...[start, ...outers].map((outer) => side.out * outer));
        const { baseline, outer } = row(beyond, input.size);
        placed.line = { baseline, centre: (line.left + line.right) / 2, backup };
        outers.push(outer);
      }
    }

    if (outers.length > 0) placed[name] = side.out * Math.max(...outers.map((outer) => side.out * outer));
  }

  return placed;
}
