import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins that a word's caption is one thing however it is given: written as a
 * block, written as the word's option, held in a composition object, or set
 * by a program on a word that had none.
 *
 * Covers:
 * - The same picture, the same two saves and the same JSON from each of the
 *   four ways in, measured against the block spelling.
 *
 * Does NOT cover:
 * - The warnings each way gives: until a caption is drawn the block spelling
 *   alone reports that it is not, see `BlissParser.captions.test.js`.
 * - What the saves and the JSON hold, see
 *   `BlissSVGBuilder.caption-saves.test.js`.
 * - A program's other calls, see `ElementHandle.captions.test.js`.
 */

const everySurface = (builder) => ({
  svgCode: builder.svgCode,
  saved: builder.toString(),
  savedWithNames: builder.toString({ preserve: true }),
  json: builder.toJSON(),
});

const setByProgram = () => {
  const builder = new BlissSVGBuilder('B464');
  builder.group(0).setOptions({ caption: 'name' });
  return builder;
};

const OTHER_WAYS_IN = [
  ['the word\'s option', () => new BlissSVGBuilder('[caption=name]|B464')],
  ['a composition object', () => new BlissSVGBuilder({
    groups: [{ options: { caption: 'name' }, glyphs: [{ codeName: 'B464', parts: [{ codeName: 'B464' }] }] }],
  })],
  ['a program\'s setOptions on the word', setByProgram],
];

describe('BlissSVGBuilder caption parity', () => {
  describe('when one caption is given to one word in each way there is', () => {
    it.each(OTHER_WAYS_IN)('gives through %s what the block spelling gives', (_way, build) => {
      const asBlock = everySurface(new BlissSVGBuilder('B464{name}'));
      expect(asBlock.saved).toBe('B464{name}');
      expect(asBlock.json.groups[0].options).toEqual({ caption: 'name' });
      expect(everySurface(build())).toEqual(asBlock);
    });
  });
});
