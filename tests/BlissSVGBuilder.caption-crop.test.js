import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { layoutTextRun } from '../src/lib/bliss-text-run.js';
import { pathInkBounds, transformPath } from '../src/lib/bliss-path-bounds.js';

/**
 * Pins where a caption stands on a picture whose crop did not keep a symbol
 * whole on the caption's side. A crop cuts no ink on purpose: the symbol is
 * drawn whole where the caption grows the picture, so the caption starts
 * after the symbol's furthest line, or stays where it is with
 * `caption-fallback=stay`.
 *
 * Covers:
 * - A crop at the bottom under a symbol that reaches past it: the push, the
 *   stay, an offset above and under 0.
 * - A crop that takes only empty space: the picture it gave before.
 * - The same at the top, for a caption above the line.
 * - A caption on the other side of the picture: the crop cuts as it did.
 * - One decision for a row of captions; a word with no caption not counted;
 *   a counted caption; the whole-line caption; a caption placed alone.
 *
 * Does NOT cover:
 * - The placing arithmetic row by row, see `bliss-caption-layout.test.js`.
 * - That the symbol is drawn whole and nothing is clipped, and every caption
 *   rule on a picture that is not cropped, see
 *   `BlissSVGBuilder.captions.test.js`.
 * - A crop at the sides and the room of a wide caption, see
 *   `BlissSVGBuilder.caption-rooms.test.js`.
 */

const svgOf = (input) => new BlissSVGBuilder(input).svgCode;
const viewBoxOf = (svg) => svg.match(/viewBox="([^"]*)"/)[1];
const captionLayer = (svg) => svg.match(/\n  <g class="bliss-captions"[^>]*>\n[\s\S]*?\n  <\/g>/)?.[0] ?? '';
const pathsIn = (markup) => [...markup.matchAll(/ d="([^"]*)"/g)].map(([, d]) => d).join('');

// The lowest ink of a text laid out on a baseline at y 0.
const inkBottom = (text) =>
  pathInkBounds(layoutTextRun(text, 3.4).pieces.map((piece) => transformPath(piece.d, 1, piece.x, 0)).join('')).maxY;

// The baseline each caption of a picture is drawn on, in order.
const baselinesOf = (svg, texts) => [...captionLayer(svg).matchAll(/<g fill="[^"]*">(.*?)<\/g>/g)]
  .map(([, inner], index) => pathInkBounds(pathsIn(inner)).maxY - inkBottom(texts[index]));

describe('BlissSVGBuilder caption crop', () => {
  // B604 reaches 18 and the crop keeps the band to 16.
  describe('when a crop at the bottom leaves a symbol reaching past it', () => {
    it('starts the caption after the lowest line of the symbol', () => {
      const svg = svgOf('[crop-bottom=4]||B604{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 23.4494');
      expect(baselinesOf(svg, ['hi'])[0]).toBeCloseTo(21.2524, 4);
    });

    it('draws the picture an offset to that line draws', () => {
      const svg = svgOf('[crop-bottom=4]||B604{hi}');
      const offset = svgOf('[crop-bottom=4;caption-offset=2]||B604{hi}');
      expect(viewBoxOf(svg)).toBe(viewBoxOf(offset));
      expect(captionLayer(svg)).toBe(captionLayer(offset));
    });

    it('leaves the caption at the crop with stay', () => {
      const svg = svgOf('[crop-bottom=4;caption-fallback=stay]||B604{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 21.4494');
      expect(baselinesOf(svg, ['hi'])[0]).toBeCloseTo(19.2524, 4);
    });

    it('reports nothing', () => {
      expect(new BlissSVGBuilder('[crop-bottom=4]||B604{hi}').warnings).toEqual([]);
    });

    it('adds nothing to the push for an offset that does not clear the symbol', () => {
      expect(viewBoxOf(svgOf('[crop-bottom=4;caption-offset=1]||B604{hi}'))).toBe('-0.75 -0.75 9.5 23.4494');
    });

    it('leaves a caption alone that its offset puts beyond the symbol', () => {
      expect(viewBoxOf(svgOf('[crop-bottom=4;caption-offset=3]||B604{hi}'))).toBe('-0.75 -0.75 9.5 24.4494');
    });

    it('pushes a caption its offset moved in out to the symbol, and leaves it with stay', () => {
      expect(viewBoxOf(svgOf('[crop-bottom=4;caption-offset=-2]||B604{hi}'))).toBe('-0.75 -0.75 9.5 23.4494');
      const stay = svgOf('[crop-bottom=4;caption-offset=-2;caption-fallback=stay]||B604{hi}');
      expect(viewBoxOf(stay)).toBe('-0.75 -0.75 9.5 19.4494');
      expect(baselinesOf(stay, ['hi'])[0]).toBeCloseTo(17.2524, 4);
    });
  });

  describe('when a crop takes only empty space', () => {
    it('starts the caption at the crop, where the symbol ends', () => {
      const svg = svgOf('[crop-bottom=2]||B604{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 23.4494');
      expect(captionLayer(svg)).toBe(captionLayer(svgOf('[crop-bottom=4]||B604{hi}')));
    });

    it('starts the caption at the crop, above the symbol\'s reach', () => {
      const svg = svgOf('[crop-bottom=2]||B313{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 23.4494');
      expect(baselinesOf(svg, ['hi'])[0]).toBeCloseTo(21.2524, 4);
    });
  });

  // The dot of B81 lies from 4 to 6 and the crop keeps the band from 6.
  describe('when a crop at the top leaves a symbol reaching past it', () => {
    it('ends a caption at the top before the highest line of the symbol', () => {
      const svg = svgOf('[crop-top=6;caption-position=top]||B313;B81{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.6994 9.5 21.4494');
      expect(baselinesOf(svg, ['hi'])[0]).toBeCloseTo(2.553, 4);
    });

    it('draws the picture a crop to that line draws', () => {
      const svg = svgOf('[crop-top=6;caption-position=top]||B313;B81{hi}');
      expect(svg).toBe(svgOf('[crop-top=4;caption-position=top]||B313;B81{hi}'));
    });

    it('leaves the caption at the crop with stay', () => {
      const svg = svgOf('[crop-top=6;caption-position=top;caption-fallback=stay]||B313;B81{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 1.3006 9.5 19.4494');
      expect(baselinesOf(svg, ['hi'])[0]).toBeCloseTo(4.553, 4);
    });
  });

  describe('when the caption stands on the other side of the picture', () => {
    it('cuts at the bottom as the crop says, for a caption at the top', () => {
      expect(viewBoxOf(svgOf('[crop-bottom=4;caption-position=top]||B604{hi}'))).toBe('-0.75 -4.6994 9.5 21.4494');
    });

    it('cuts at the top as the crop says, for a caption at the bottom', () => {
      expect(viewBoxOf(svgOf('[crop-top=6]||B313;B81{hi}'))).toBe('-0.75 5.25 9.5 19.4494');
    });
  });

  describe('when the line holds more than one word', () => {
    it('moves every caption of the row when one word reaches past the crop', () => {
      const svg = svgOf('[crop-bottom=4]||B313{a}//B604{b}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 25.5 23.4494');
      const [first, second] = baselinesOf(svg, ['a', 'b']);
      expect(first).toBeCloseTo(21.2524, 4);
      expect(second).toBeCloseTo(21.2524, 4);
    });

    it('does not count a word that carries no caption', () => {
      const svg = svgOf('[crop-bottom=4]||B313{a}//B604');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 25.5 21.4494');
      expect(baselinesOf(svg, ['a'])[0]).toBeCloseTo(19.2524, 4);
    });

    it('counts a word a counted caption reaches', () => {
      const svg = svgOf('[crop-bottom=4]||[caption-span=2]|B313{a}//B604');
      expect(baselinesOf(svg, ['a'])[0]).toBeCloseTo(21.2524, 4);
    });

    it('counts every word for the whole-line caption', () => {
      const svg = svgOf('[crop-bottom=4;caption=a]||B313//B604');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 25.5 23.4494');
      expect(baselinesOf(svg, ['a'])[0]).toBeCloseTo(21.2524, 4);
    });

    it('keeps a caption placed alone where its own backup says stay, and pushes the row', () => {
      const svg = svgOf('[crop-bottom=4]||[caption-fallback=stay]|B604{a}//B604{b}');
      const [alone, row] = baselinesOf(svg, ['a', 'b']);
      expect(alone).toBeCloseTo(19.2524, 4);
      expect(row).toBeCloseTo(21.2524, 4);
    });
  });

  // The first character of each word ends at 16 or above; the second reaches
  // past where the caption would start.
  describe('when a later character of the word is the one that reaches furthest', () => {
    it('starts the caption after that character\'s lowest line, past a crop', () => {
      const svg = svgOf('[crop-bottom=4]||B313/B604{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 19.5 23.4494');
      expect(baselinesOf(svg, ['hi'])[0]).toBeCloseTo(21.2524, 4);
    });

    it('pushes a caption its offset moved in off that character\'s lines', () => {
      expect(viewBoxOf(svgOf('[caption-offset=-3]||B81/B155{hello}'))).toBe('-0.75 -0.75 14.5 25.4494');
      expect(viewBoxOf(svgOf('[caption-offset=-3]||B81{hello}'))).toBe('-0.75 -0.75 8.3905 22.4494');
    });
  });

  // A band of five units and an offset of eight toward the symbols: the row
  // stands past the band's other edge.
  describe('when an offset moves a caption through the band and out at its other edge', () => {
    const topAndHeight = (svg) => viewBoxOf(svg).split(' ').map(Number).filter((_, index) => index % 2 === 1);

    it('grows the picture at the bottom to hold a caption written for the top', () => {
      expect(viewBoxOf(svgOf('[crop-bottom=15;caption-position=top;caption-offset=-8]||B313{hi}'))).toBe('-0.75 -0.75 9.5 8.75');
    });

    it('grows the picture at the top to hold a caption written for the bottom', () => {
      expect(topAndHeight(svgOf('[crop-top=15;caption-offset=-8]||B81{hi}'))).toEqual([12, 8.75]);
    });

    it('cuts a caption that stays inside the band no differently', () => {
      expect(viewBoxOf(svgOf('[crop-bottom=4;caption-position=top;caption-offset=-8]||B313{hi}'))).toBe('-0.75 -0.75 9.5 17.5');
    });
  });
});
