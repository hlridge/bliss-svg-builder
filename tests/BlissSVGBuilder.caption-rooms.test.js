import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { layoutTextRun, CAPTION_LETTER_SPACE } from '../src/lib/bliss-text-run.js';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';

/**
 * Pins the room a caption gives the words it is written for: a caption wider
 * than its word, its counted words or its line gives that stretch the
 * caption's width, half of the extra before the first word and half after the
 * last, so no caption reaches into a neighbour's.
 *
 * Covers:
 * - A wide caption on one word, on counted words and on the whole line: where
 *   the words move to, where the caption stands, how wide the picture gets.
 * - A caption no wider than its stretch moves nothing.
 * - What a room leaves alone: the word's own measures, and a save.
 * - A room next to `min-width`, `center` and the crops at the sides.
 * - A room on a word whose indicator reaches left of it.
 * - Rooms after a caption size too large for a picture was dropped.
 * - The caption of a picture that holds no word.
 * - A whole-line caption on a line with a space at an end.
 *
 * Does NOT cover:
 * - Which captions are drawn and what the markup holds, see
 *   `BlissSVGBuilder.captions.test.js`.
 * - The rows and the box above and below, see `bliss-caption-layout.test.js`.
 */

const LONG = 'a long caption here';
const widthOf = (text, size = 3.4) => {
  const { inkLeft, inkRight } = layoutTextRun(text, size, {}, CAPTION_LETTER_SPACE);
  return inkRight - inkLeft;
};
const viewBoxOf = (builder) => builder.svgCode.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
const wordXs = (builder) => builder.elements.children.filter((group) => !group.isSpaceGroup).map((group) => group.x);
const captionsOf = (builder) => {
  const layer = builder.svgCode.match(/\n  <g class="bliss-captions"[^>]*>\n[\s\S]*?\n  <\/g>/)?.[0] ?? '';
  return [...layer.matchAll(/<g fill="[^"]*">(.*?)<\/g>/g)]
    .map(([, inner]) => pathInkBounds([...inner.matchAll(/ d="([^"]*)"/g)].map(([, d]) => d).join('')));
};
const build = (input) => new BlissSVGBuilder(input);

describe('BlissSVGBuilder caption rooms', () => {
  describe('when a caption is wider than its word', () => {
    const extra = widthOf(LONG) - 8;

    it('moves the word in by half of the extra and every later word by all of it', () => {
      const [first, second] = wordXs(build(`B313{${LONG}}//B291`));
      expect(extra).toBeGreaterThan(4);
      expect(first).toBeCloseTo(extra / 2, 4);
      expect(second).toBeCloseTo(16 + extra, 4);
    });

    it('stands the caption over the room, from the picture\'s left edge', () => {
      const [caption] = captionsOf(build(`B313{${LONG}}//B291`));
      expect(caption.minX).toBeCloseTo(0, 4);
      // a caption's outline is rounded where it is kept and again where it is
      // placed: a written number is within one unit of the fourth decimal
      expect(Math.abs(caption.maxX - widthOf(LONG))).toBeLessThan(0.00011);
    });

    it('widens the picture by the extra', () => {
      expect(viewBoxOf(build(`B313{${LONG}}//B291`))[2]).toBeCloseTo(25.5 + extra, 4);
    });

    it('gives the last word of a line the half after it too', () => {
      const builder = build(`B291//B313{${LONG}}`);
      expect(wordXs(builder)[1]).toBeCloseTo(16 + extra / 2, 4);
      expect(viewBoxOf(builder)[2]).toBeCloseTo(25.5 + extra, 4);
      expect(Math.abs(captionsOf(builder)[0].maxX - (24 + extra))).toBeLessThan(0.00011);
    });

    it('keeps two wide captions next to each other apart', () => {
      const [first, second] = captionsOf(build(`B313{${LONG}}//B291{${LONG}}`));
      // 8 is the room between the two words, which the rooms leave as it was
      expect(second.minX - first.maxX).toBeCloseTo(8, 4);
    });

    it('leaves the word\'s own measures as they are', () => {
      const [word] = build(`B313{${LONG}}`).elements.children;
      expect([word.width, word.baseWidth, word.advanceX]).toEqual([8, 8, 10]);
    });

    it('reads the room from the caption\'s own size', () => {
      const builder = build(`[caption-size=6]|B313{${LONG}}`);
      expect(wordXs(builder)[0]).toBeCloseTo((widthOf(LONG, 6) - 8) / 2, 4);
    });

    it('writes no position into a save', () => {
      expect(build(`B313{${LONG}}//B291`).toString()).toBe(`B313{${LONG}}//B291`);
    });
  });

  describe('when a caption is no wider than its word', () => {
    it('moves nothing', () => {
      const builder = build('B313{hi}//B291');
      expect(wordXs(builder)).toEqual(wordXs(build('B313//B291')));
      expect(viewBoxOf(builder)[2]).toBe(25.5);
    });

    it('moves nothing for a caption exactly as wide as its word', () => {
      const size = 3.4 * 8 / widthOf('wide');
      const builder = build(`[caption-size=${size}]|B313{wide}//B291`);
      expect(wordXs(builder)[1] - wordXs(builder)[0]).toBeCloseTo(16, 6);
    });
  });

  describe('when a caption is counted over several words', () => {
    const wide = 'a caption that is wider than two symbols and the space';
    const extra = widthOf(wide) - 24;

    it('gives the counted words the room together and moves none of them apart', () => {
      const [first, second, third] = wordXs(build(`[caption-span=2]|B313{${wide}}//B291//B313`));
      expect(extra).toBeGreaterThan(0);
      expect(first).toBeCloseTo(extra / 2, 4);
      expect(second).toBeCloseTo(16 + extra / 2, 4);
      expect(third).toBeCloseTo(32 + extra, 4);
    });

    it('centres the caption on the counted words', () => {
      const [caption] = captionsOf(build(`[caption-span=2]|B313{${wide}}//B291//B313`));
      expect((caption.minX + caption.maxX) / 2).toBeCloseTo(extra / 2 + 12, 4);
    });

    it('gives a count past the end of the line the words the line has', () => {
      const [first, second] = wordXs(build(`[caption-span=5]|B313{${wide}}//B291`));
      expect(first).toBeCloseTo(extra / 2, 4);
      expect(second).toBeCloseTo(16 + extra / 2, 4);
    });

    it('moves nothing where the counted words are wider than the caption', () => {
      const input = '[caption-span=3]|B513/B10{my name is}//B464//B894;B81';
      const builder = build(input);
      const plain = build('B513/B10//B464//B894;B81');
      expect(wordXs(builder)).toEqual(wordXs(plain));
      expect(viewBoxOf(builder)[2]).toBe(viewBoxOf(plain)[2]);
    });
  });

  describe('when the caption of the whole line is wider than the line', () => {
    const extra = widthOf(LONG) - 8;

    it('moves every word in by half of the extra and widens the picture by all of it', () => {
      const builder = build(`[caption=${LONG}]||B313`);
      expect(wordXs(builder)[0]).toBeCloseTo(extra / 2, 4);
      expect(viewBoxOf(builder)[2]).toBeCloseTo(9.5 + extra, 4);
      expect(captionsOf(builder)[0].minX).toBeCloseTo(0, 4);
    });

    it('counts the rooms of the words as part of the line', () => {
      const wider = `${LONG} and then some more words`;
      const builder = build(`[caption=${wider}]||B313{${LONG}}`);
      const [word, line] = captionsOf(builder);
      expect(Math.abs((word.minX + word.maxX) / 2 - (line.minX + line.maxX) / 2)).toBeLessThan(0.00011);
      expect(line.minX).toBeCloseTo(0, 4);
      expect(viewBoxOf(builder)[2]).toBeCloseTo(widthOf(wider) + 1.5, 4);
    });

    it('centres on the line with the rooms of its words, not on the words alone', () => {
      const builder = build(`[caption=hi]||B313{${LONG}}//B291`);
      const [, line] = captionsOf(builder);
      expect((line.minX + line.maxX) / 2).toBeCloseTo((24 + extra) / 2, 4);
    });

    it('moves nothing where the line is wider', () => {
      const builder = build('[caption=hi]||B313//B291');
      expect(wordXs(builder)).toEqual([0, 16]);
      expect(viewBoxOf(builder)[2]).toBe(25.5);
    });

    it('gives a picture that holds no word the caption\'s width', () => {
      const builder = build('[caption=hello]||');
      const [caption] = captionsOf(builder);
      expect(caption.minX).toBeCloseTo(0, 4);
      expect(Math.abs(caption.maxX - widthOf('hello'))).toBeLessThan(0.00011);
      expect(viewBoxOf(builder)[2]).toBeCloseTo(widthOf('hello') + 1.5, 4);
    });
  });

  describe('when a space stands at an end of the line', () => {
    const places = (builder) => builder.elements.children.map((group) => Number(group.x.toFixed(6)));

    it.each(['//B313', 'B313//', '//B313//'])('gives the caption of the line %s the room the word\'s own caption gets', (line) => {
      const ofTheLine = build(`[caption=${LONG}]||${line}`);
      const ofTheWord = build(line.replace('B313', `B313{${LONG}}`));
      expect(viewBoxOf(ofTheLine)).toEqual(viewBoxOf(ofTheWord));
      expect(places(ofTheLine)).toEqual(places(ofTheWord));
    });

    it('holds the caption of the line in the picture behind a space that starts it', () => {
      // regression: the picture ended short of the caption by half of what the line lacked
      const builder = build('[caption=alhonsks]||//B291');
      const [x, , width] = viewBoxOf(builder);
      const [caption] = captionsOf(builder);
      expect(caption.minX).toBeCloseTo(6, 4);
      expect(caption.maxX).toBeCloseTo(x + width - 0.75, 4);
    });
  });

  describe('when the picture has a width or a crop of its own', () => {
    const width = widthOf(LONG);

    it('keeps the room at the left of a min-width that is wider', () => {
      const builder = build(`[min-width=40]||B313{${LONG}}`);
      expect(width).toBeLessThan(40);
      expect(viewBoxOf(builder).slice(0, 3)).toEqual([-0.75, -0.75, 41.5]);
      expect(wordXs(builder)[0]).toBeCloseTo((width - 8) / 2, 4);
    });

    it('centres the room, not the symbol alone, in a centred min-width', () => {
      const [x, , boxWidth] = viewBoxOf(build(`[min-width=40;center]||B313{${LONG}}`));
      expect(boxWidth).toBe(41.5);
      expect(x).toBeCloseTo(-0.75 - (40 - width) / 2, 4);
    });

    it('lets a min-width that is narrower than the room change nothing', () => {
      expect(build(`[min-width=10]||B313{${LONG}}`).svgCode).toBe(build(`B313{${LONG}}`).svgCode);
    });

    it('never cuts a caption with an automatic crop at a side', () => {
      const [x, , boxWidth] = viewBoxOf(build(`[crop-left=auto;crop-right=auto]||[x=4]|B313{${LONG}}`));
      expect(x).toBeCloseTo(4 - 0.75, 4);
      expect(boxWidth).toBeCloseTo(width + 1.5, 4);
    });

    it('still crops to the symbols where the caption is the narrower', () => {
      const [x, , boxWidth] = viewBoxOf(build('[crop-left=auto;crop-right=auto]||[x=4]|B313{hi}'));
      expect(x).toBeCloseTo(4 - 0.75, 4);
      expect(boxWidth).toBeCloseTo(9.5, 4);
    });

    it('cuts a caption with a crop given as a number', () => {
      const [x, , boxWidth] = viewBoxOf(build(`[crop-left=2]||B313{${LONG}}`));
      expect(x).toBe(1.25);
      expect(boxWidth).toBeCloseTo(width + 1.5 - 2, 4);
    });
  });

  describe('when a caption size too large for a picture is dropped', () => {
    it.each([
      `[caption-size=1e308]|B313{${LONG}}//B291`,
      `[margin=1e308]||[caption-size=6]|B313{${LONG}}//B291`,
      `[caption-size=1e308]||[caption=${LONG}]|B313//B291`,
    ])('gives %s the rooms of the size the captions are drawn at', (input) => {
      expect(build(input).svgCode).toBe(build(`B313{${LONG}}//B291`).svgCode);
    });

    it('gives the line the room of its own caption at the size it is drawn at', () => {
      expect(build(`[caption-size=1e308;caption=${LONG}]||B313`).svgCode).toBe(build(`[caption=${LONG}]||B313`).svgCode);
    });
  });

  describe('when the first word\'s indicator reaches left of it', () => {
    it('leaves the picture as it is for a caption the reach already holds', () => {
      // the indicator is 2 wide over a base of 1, and this caption lies between the two
      const builder = build('B19;B97{a}');
      const plain = build('B19;B97');
      expect(widthOf('a')).toBeGreaterThan(1);
      expect(widthOf('a')).toBeLessThan(2);
      expect(wordXs(builder)).toEqual(wordXs(plain));
      expect(viewBoxOf(builder)[2]).toBe(viewBoxOf(plain)[2]);
    });

    it('lets a wider caption\'s room hold the reach', () => {
      const builder = build(`B19;B97{${LONG}}`);
      const [caption] = captionsOf(builder);
      expect(caption.minX).toBeCloseTo(0, 4);
      expect(wordXs(builder)[0]).toBeCloseTo((widthOf(LONG) - 1) / 2, 4);
      expect(viewBoxOf(builder)[2]).toBeCloseTo(widthOf(LONG) + 1.5, 4);
    });
  });

  describe('when a word has a background', () => {
    it('paints the word, not its room', () => {
      const svg = build(`[background=yellow]|B313{${LONG}}`).svgCode;
      const [, x, width] = svg.match(/<rect[^>]*x="([^"]*)"[^>]*width="([^"]*)"[^>]*fill="yellow"/) ?? [];
      const plain = build('[background=yellow]|B313').svgCode.match(/<rect[^>]*x="([^"]*)"[^>]*width="([^"]*)"[^>]*fill="yellow"/);
      expect(Number(width)).toBe(Number(plain[2]));
      expect(Number(x) - Number(plain[1])).toBeCloseTo((widthOf(LONG) - 8) / 2, 4);
    });
  });
});
