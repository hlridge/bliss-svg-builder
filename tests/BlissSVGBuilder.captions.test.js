import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { layoutTextRun, CAPTION_LETTER_SPACE } from '../src/lib/bliss-text-run.js';
import { pathInkBounds, transformPath } from '../src/lib/bliss-path-bounds.js';

/**
 * Pins how a caption is drawn: which captions are drawn at all, where their
 * letters stand, how the picture's box grows around them, and what the
 * markup holds.
 *
 * Covers:
 * - The box: the band the crop kept plus the rows that lie outside it, then
 *   the margins; a written viewBox wins; a crop keeps what it kept.
 * - A symbol that reaches past what a crop kept: drawn whole where a caption
 *   grows the picture, and cut as the crop cuts alone on a side a flipped
 *   caption left.
 * - Each caption value read from the word it is written on, then from the
 *   picture: side, offset, backup, size, color.
 * - The markup: one group after every symbol, one group for each caption,
 *   letters as filled paths, an empty box for a letter with no shape.
 * - Captions that are not drawn: blank, on a character, reached by a counted
 *   caption; spaces at the ends; a line break.
 * - A caption given as a transient option: drawn, never saved.
 * - A caption size or offset too large for a picture to carry: dropped with
 *   the other options that size the picture, and named.
 * - A save read back draws the same picture.
 *
 * Does NOT cover:
 * - The placing arithmetic row by row, see `bliss-caption-layout.test.js`.
 * - The room a wide caption gives its word, see
 *   `BlissSVGBuilder.caption-rooms.test.js`.
 * - What is stored and saved, see `BlissSVGBuilder.caption-storage.test.js`
 *   and `BlissSVGBuilder.caption-saves.test.js`.
 * - The reports for captions that are kept and not drawn, see
 *   `BlissParser.captions.test.js`.
 */

const svgOf = (input) => new BlissSVGBuilder(input).svgCode;
const viewBoxOf = (svg) => svg.match(/viewBox="([^"]*)"/)[1];
const codesOf = (input) => new BlissSVGBuilder(input).warnings.map((warning) => warning.code);
const captionLayer = (svg) => svg.match(/\n  <g class="bliss-captions"[^>]*>\n[\s\S]*?\n  <\/g>/)?.[0] ?? '';
const pathsIn = (markup) => [...markup.matchAll(/ d="([^"]*)"/g)].map(([, d]) => d).join('');

// Each caption of a picture: its color and the box of its ink.
const captionsOf = (svg) => [...captionLayer(svg).matchAll(/<g fill="([^"]*)">(.*?)<\/g>/g)]
  .map(([, fill, inner]) => ({ fill, ink: pathInkBounds(pathsIn(inner)) }));

// The ink of a text laid out from x 0 on a baseline at y 0.
const runInk = (text, size = 3.4) =>
  pathInkBounds(layoutTextRun(text, size, {}, CAPTION_LETTER_SPACE).pieces.map((piece) => transformPath(piece.d, 1, piece.x, 0)).join(''));
const baselineOf = (caption, text, size) => caption.ink.maxY - runInk(text, size).maxY;
const centreOf = (caption) => (caption.ink.minX + caption.ink.maxX) / 2;

describe('BlissSVGBuilder captions', () => {
  describe('when a word has a caption', () => {
    it('grows the box by the caption\'s row under the band', () => {
      expect(viewBoxOf(svgOf('B313{hi}'))).toBe('-0.75 -0.75 9.5 25.4494');
    });

    it('draws the caption\'s letters on the row\'s baseline', () => {
      const [caption] = captionsOf(svgOf('B313{hi}'));
      expect(baselineOf(caption, 'hi')).toBeCloseTo(23.2524, 4);
    });

    it('centres the letters on the word', () => {
      const [first, second] = captionsOf(svgOf('B313{hi}//B291{there}'));
      expect(centreOf(first)).toBeCloseTo(4, 4);
      // a caption's outline is rounded where it is kept and again where it is
      // placed: a written number is within one unit of the fourth decimal
      expect(Math.abs(centreOf(second) - 20)).toBeLessThan(0.00011);
    });

    it('draws the letters at the caption size', () => {
      const [caption] = captionsOf(svgOf('B313{hi}'));
      expect(Math.abs((caption.ink.maxX - caption.ink.minX) - (runInk('hi').maxX - runInk('hi').minX))).toBeLessThan(0.00011);
      expect(caption.ink.maxY - caption.ink.minY).toBeCloseTo(runInk('hi').maxY - runInk('hi').minY, 4);
    });

    it('draws the same from the option as from the block', () => {
      expect(svgOf('[caption=hi]|B313')).toBe(svgOf('B313{hi}'));
    });

    it('reports nothing', () => {
      expect(codesOf('B313{hi}')).toEqual([]);
    });
  });

  describe('when the picture places its captions', () => {
    it('grows the box above the band for the top', () => {
      expect(viewBoxOf(svgOf('[caption-position=top]||B313{hi}'))).toBe('-0.75 -4.6994 9.5 25.4494');
    });

    it('draws a caption at the top on the row above the band', () => {
      const [caption] = captionsOf(svgOf('[caption-position=top]||B313{hi}'));
      expect(baselineOf(caption, 'hi')).toBeCloseTo(-1.447, 4);
    });

    it('leaves the box alone when the offset puts the row inside the band', () => {
      expect(viewBoxOf(svgOf('[caption-offset=-4]||B313{hi}'))).toBe('-0.75 -0.75 9.5 21.5');
    });

    it('leaves the box alone when the offset puts a row at the top inside the band', () => {
      expect(viewBoxOf(svgOf('[caption-position=top;caption-offset=-4]||B313{hi}'))).toBe('-0.75 -0.75 9.5 21.5');
    });

    it('grows the box by the part of a row that lies outside the band', () => {
      expect(viewBoxOf(svgOf('[caption-offset=-2]||B313{hi}'))).toBe('-0.75 -0.75 9.5 23.4494');
    });

    it('moves the row further out for an offset above 0', () => {
      expect(viewBoxOf(svgOf('[caption-offset=2]||B313{hi}'))).toBe('-0.75 -0.75 9.5 27.4494');
    });

    it('pushes a caption that is in the way of its symbol back out of the band', () => {
      const svg = svgOf('[caption-offset=-4]||B604{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 25.4494');
      expect(captionLayer(svg)).toBe(captionLayer(svgOf('B604{hi}')));
    });

    it('leaves a caption that is in the way where it is with stay', () => {
      const svg = svgOf('[caption-offset=-4;caption-fallback=stay]||B604{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 21.5');
      expect(baselineOf(captionsOf(svg)[0], 'hi')).toBeCloseTo(19.2524, 4);
    });

    it('moves every caption of the line when one word is in the way', () => {
      const [first, second] = captionsOf(svgOf('[caption-offset=-4]||B313{hi}//B604{hi}'));
      expect(baselineOf(first, 'hi')).toBeCloseTo(23.2524, 4);
      expect(baselineOf(second, 'hi')).toBeCloseTo(23.2524, 4);
    });

    it('sizes the row and the letters from the caption size', () => {
      const svg = svgOf('[caption-size=5]||B313{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 26.955');
      expect(baselineOf(captionsOf(svg)[0], 'hi', 5)).toBeCloseTo(24.43, 4);
    });

    it('puts the margins around the grown box', () => {
      expect(viewBoxOf(svgOf('[margin=2]||B313{hi}'))).toBe('-2 -2 12 27.9494');
    });

    it('keeps a written viewBox as written', () => {
      expect(viewBoxOf(svgOf('[viewBox=0 0 10 10]||B313{hi}'))).toBe('0 0 10 10');
    });

    it('falls back to the built-in value where the one written is refused', () => {
      expect(viewBoxOf(svgOf('[caption-size=0]||B313{hi}'))).toBe('-0.75 -0.75 9.5 25.4494');
      expect(viewBoxOf(svgOf('[caption-position=left]||B313{hi}'))).toBe('-0.75 -0.75 9.5 25.4494');
      expect(viewBoxOf(svgOf('[caption-offset=abc]||B313{hi}'))).toBe('-0.75 -0.75 9.5 25.4494');
      expect(viewBoxOf(svgOf('[caption-offset=-4;caption-fallback=sideways]||B604{hi}'))).toBe('-0.75 -0.75 9.5 25.4494');
    });

    it.each(['flip-push', 'flip-stay'])('stands a caption that is in the way on the other side, where that side has room, with %s', (fallback) => {
      const svg = svgOf(`[caption-offset=-4;caption-fallback=${fallback}]||B604{hi}`);
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 21.5');
      expect(baselineOf(captionsOf(svg)[0], 'hi')).toBeCloseTo(2.553, 4);
    });

    it('pushes a flipped caption out on the other side where that side has no room, with flip-push', () => {
      // note: the compact crop keeps 4 to 20; the caption asked for under the
      // symbol is in the way of its base, and at the top of its indicator
      const svg = svgOf('[crop=compact;caption-offset=-4;caption-fallback=flip-push]||B367;B81{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 -0.6994 9.5 21.4494');
      expect(baselineOf(captionsOf(svg)[0], 'hi')).toBeCloseTo(2.553, 4);
    });

    it('leaves a flipped caption over the lines on the other side where that side has no room, with flip-stay', () => {
      const svg = svgOf('[crop=compact;caption-offset=-4;caption-fallback=flip-stay]||B367;B81{hi}');
      expect(viewBoxOf(svg)).toBe('-0.75 3.25 9.5 17.5');
      expect(baselineOf(captionsOf(svg)[0], 'hi')).toBeCloseTo(6.553, 4);
    });

    it('flips a caption asked for at the top to the bottom the same way', () => {
      const pushed = svgOf('[crop=compact;caption-position=top;caption-offset=-4;caption-fallback=flip-push]||B355;B86{hi}');
      expect(viewBoxOf(pushed)).toBe('-0.75 -0.75 9.5 21.4494');
      expect(baselineOf(captionsOf(pushed)[0], 'hi')).toBeCloseTo(19.2524, 4);
      const stayed = svgOf('[crop=compact;caption-position=top;caption-offset=-4;caption-fallback=flip-stay]||B355;B86{hi}');
      expect(viewBoxOf(stayed)).toBe('-0.75 -0.75 9.5 17.5');
      expect(baselineOf(captionsOf(stayed)[0], 'hi')).toBeCloseTo(15.2524, 4);
    });

    it('flips the caption of one word alone where the word wrote the backup', () => {
      const [first, second] = captionsOf(svgOf('[caption-offset=-4]||[caption-fallback=flip-stay]|B604{hi}//B604{hi}'));
      expect(baselineOf(first, 'hi')).toBeCloseTo(2.553, 4);
      expect(baselineOf(second, 'hi')).toBeCloseTo(23.2524, 4);
    });
  });

  describe('when the picture is cropped', () => {
    it('counts the rows from the band a compact crop kept', () => {
      expect(viewBoxOf(svgOf('[crop=compact]||B313;B81{hi}'))).toBe('-0.75 3.25 9.5 21.4494');
    });

    it('keeps of the symbols what an automatic crop keeps without the caption', () => {
      const [, y, , height] = viewBoxOf(svgOf('[crop=auto]||B313;B81{hi}')).split(' ').map(Number);
      const [, plainY, , plainHeight] = viewBoxOf(svgOf('[crop=auto]||B313;B81')).split(' ').map(Number);
      expect(y).toBe(plainY);
      expect(height).toBeCloseTo(plainHeight + 3.9494, 4);
    });

    it('counts what a symbol shows past the band on the caption\'s side when it asks whether the symbol is in the way', () => {
      const svg = svgOf('[crop-top=6;caption-position=top;caption-offset=-1]||B313;B81{hi}');
      expect(baselineOf(captionsOf(svg)[0], 'hi')).toBeCloseTo(2.553, 4);
      expect(viewBoxOf(svg)).toBe('-0.75 -0.6994 9.5 21.4494');
    });

    it('draws a symbol whole where the caption grows the picture past what the crop kept', () => {
      const symbolsOf = (svg) => svg.match(/\n  <g class="bliss-content"[^>]*>\n[\s\S]*?\n  <\/g>/)[0];
      const svg = svgOf('[crop-bottom=4]||B604{hi}');
      expect(symbolsOf(svg)).toBe(symbolsOf(svgOf('B604')));
      expect(svg).not.toMatch(/clip-path|<clipPath|<svg[\s\S]+<svg/);
    });

    // A caption moves no crop: the side a flipped caption left has no caption,
    // so the crop cuts a symbol there as it does on a picture with no caption.
    it.each(['flip-push', 'flip-stay'])('draws the bottom a caption left as the crop draws it with no caption, with %s', (fallback) => {
      const [, top, , height] = viewBoxOf(svgOf(`[crop-bottom=4;caption-fallback=${fallback}]||B604{hi}`)).split(' ').map(Number);
      const [, plainTop, , plainHeight] = viewBoxOf(svgOf('[crop-bottom=4]||B604')).split(' ').map(Number);
      expect(top + height).toBeCloseTo(plainTop + plainHeight, 4);
      expect(top).toBeCloseTo(-4.6994, 4);
    });

    it.each(['flip-push', 'flip-stay'])('draws the top a caption left as the crop draws it with no caption, with %s', (fallback) => {
      const flipped = `[crop-top=6;caption-position=top;caption-offset=-1;caption-fallback=${fallback}]||B313;B81{hi}`;
      const [, top, , height] = viewBoxOf(svgOf(flipped)).split(' ').map(Number);
      const [, plainTop] = viewBoxOf(svgOf('[crop-top=6]||B313;B81')).split(' ').map(Number);
      expect(top).toBe(plainTop);
      expect(top + height).toBeCloseTo(23.6994, 4);
    });

    it('counts the rows from the band a bottom crop kept', () => {
      expect(viewBoxOf(svgOf('[crop-bottom=2]||B313{hi}'))).toBe('-0.75 -0.75 9.5 23.4494');
    });
  });

  describe('when a word writes values for its own caption', () => {
    it('puts that caption on its own side and grows the box on both', () => {
      const svg = svgOf('[caption-position=top]|B313{a}//B291{b}');
      expect(viewBoxOf(svg)).toBe('-0.75 -4.6994 25.5 29.3988');
      const [first, second] = captionsOf(svg);
      expect(baselineOf(first, 'a')).toBeCloseTo(-1.447, 4);
      expect(baselineOf(second, 'b')).toBeCloseTo(23.2524, 4);
    });

    it('stands a row on one baseline, sized by its largest caption', () => {
      const svg = svgOf('[caption-size=5]|B313{a}//B291{b}');
      const [first, second] = captionsOf(svg);
      expect(baselineOf(first, 'a', 5)).toBeCloseTo(24.43, 4);
      expect(baselineOf(second, 'b')).toBeCloseTo(24.43, 4);
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 25.5 26.955');
    });

    it('places a caption whose word wrote an offset alone', () => {
      const [first, second] = captionsOf(svgOf('[caption-offset=-4]|B313{a}//B291{b}'));
      expect(baselineOf(first, 'a')).toBeCloseTo(19.2524, 4);
      expect(baselineOf(second, 'b')).toBeCloseTo(23.2524, 4);
    });

    it('keeps a caption alone where its own backup says stay', () => {
      const [first, second] = captionsOf(svgOf('[caption-offset=-4;caption-fallback=stay]|B604{a}//B313{b}'));
      expect(baselineOf(first, 'a')).toBeCloseTo(19.2524, 4);
      expect(baselineOf(second, 'b')).toBeCloseTo(23.2524, 4);
    });

    it('gives a caption whose word wrote only a backup the picture\'s offset', () => {
      const [first, second] = captionsOf(svgOf('[caption-offset=-4]||B604{a}//[caption-fallback=stay]|B313{b}'));
      expect(baselineOf(first, 'a')).toBeCloseTo(23.2524, 4);
      expect(baselineOf(second, 'b')).toBeCloseTo(19.2524, 4);
    });

    it('draws nothing for values on a word that has no caption, and reports nothing', () => {
      const input = '[caption-size=5]|B313';
      expect(svgOf(input)).toBe(svgOf('B313'));
      expect(codesOf(input)).toEqual([]);
      expect(new BlissSVGBuilder(input).toString()).toBe(input);
    });

    it('hands no caption value down from a word to anything inside it', () => {
      expect(svgOf('[caption-size=5]|B313{a}')).not.toContain('caption-size');
      expect(svgOf('[caption-size=5]|B313{a}')).not.toContain('captionSize');
    });
  });

  describe('when the line has a caption for the whole of it', () => {
    it('draws one caption, centred on the line', () => {
      const captions = captionsOf(svgOf('[caption=hi]||B313//B291'));
      expect(captions).toHaveLength(1);
      expect(centreOf(captions[0])).toBeCloseTo(12, 4);
      expect(baselineOf(captions[0], 'hi')).toBeCloseTo(23.2524, 4);
    });

    it('takes the row beyond the word captions', () => {
      const svg = svgOf('[caption=all]||B313{hi}');
      const [word, line] = captionsOf(svg);
      expect(baselineOf(word, 'hi')).toBeCloseTo(23.2524, 4);
      expect(baselineOf(line, 'all')).toBeCloseTo(27.2018, 4);
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 29.3988');
    });

    it('stays at the bottom when a word puts its own caption on top', () => {
      const [word, line] = captionsOf(svgOf('[caption=all]||[caption-position=top]|B313{a}'));
      expect(baselineOf(word, 'a')).toBeCloseTo(-1.447, 4);
      expect(baselineOf(line, 'all')).toBeCloseTo(23.2524, 4);
    });

    it('is drawn on a picture that holds no word', () => {
      expect(captionsOf(svgOf('[caption=hello]||'))).toHaveLength(1);
    });
  });

  describe('when the markup is written', () => {
    it('writes one group of captions after every symbol', () => {
      const svg = svgOf('B313{hi}//B291{there}');
      expect(svg.match(/class="bliss-captions"/g)).toHaveLength(1);
      expect(svg.indexOf('class="bliss-captions"')).toBeGreaterThan(svg.lastIndexOf('M16,8h8'));
      expect(svg.endsWith(`${captionLayer(svg)}\n</svg>`)).toBe(true);
    });

    it('sets every paint the root could hand down on that group', () => {
      expect(svgOf('B313{hi}')).toContain(
        '  <g class="bliss-captions" fill="none" stroke="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="0.5">');
    });

    it('writes one group for each caption, its letters as one filled path', () => {
      const layer = captionLayer(svgOf('B313{hi}//B291{there}'));
      expect(layer.match(/<g fill="#000000"><path d="M[^"]*"\/><\/g>/g)).toHaveLength(2);
    });

    it('writes no group of captions where no caption is drawn', () => {
      expect(svgOf('B313')).not.toContain('bliss-captions');
    });

    it('writes no text element', () => {
      expect(svgOf('B313{hi}')).not.toContain('<text');
    });

    it('draws a caption in its word\'s color', () => {
      expect(captionsOf(svgOf('[color=red]|B313{hi}'))[0].fill).toBe('red');
    });

    it('draws a caption in the picture\'s color where its word writes none', () => {
      expect(captionsOf(svgOf('[color=red]||B313{hi}'))[0].fill).toBe('red');
    });

    it('draws every caption in the picture\'s caption color, before a word\'s own color', () => {
      expect(captionsOf(svgOf('[caption-color=blue]||[color=red]|B313{hi}'))[0].fill).toBe('blue');
    });

    it('draws a caption in the caption color its word writes, before the picture\'s', () => {
      const captions = captionsOf(svgOf('[caption-color=blue]||[caption-color=green]|B313{hi}//B291{x}'));
      expect(captions.map((caption) => caption.fill)).toEqual(['green', 'blue']);
    });

    it('draws the whole-line caption in the picture\'s caption color, else the picture\'s color', () => {
      expect(captionsOf(svgOf('[caption=hi;caption-color=green;color=red]||B313'))[0].fill).toBe('green');
      expect(captionsOf(svgOf('[caption=hi;color=red]||[color=blue]|B313'))[0].fill).toBe('red');
      expect(captionsOf(svgOf('[color=blue]||[color=red]|B313{hi}'))[0].fill).toBe('red');
    });

    it('escapes a color for the markup', () => {
      const svg = new BlissSVGBuilder('B313{hi}', { captionColor: 'a"b<c' }).svgCode;
      expect(captionLayer(svg)).toContain('<g fill="a&quot;b&lt;c">');
    });

    it('keeps a word\'s own attributes off its caption', () => {
      const svg = svgOf('[data-x=1]|B313{hi}');
      expect(svg).toContain('data-x="1"');
      expect(captionLayer(svg)).not.toContain('data-x');
    });

    it('writes the caption outside its word\'s link', () => {
      const svg = svgOf('[href=https://example.com]|B313{hi}');
      expect(svg.indexOf('class="bliss-captions"')).toBeGreaterThan(svg.lastIndexOf('</a>'));
    });

    it('writes the caption outside a link around the whole picture', () => {
      const svg = svgOf('[href=https://example.com]||B313{hi}');
      expect(svg.indexOf('class="bliss-captions"')).toBeGreaterThan(svg.lastIndexOf('</a>'));
    });
  });

  describe('when a letter of a caption has no shape', () => {
    it('draws an empty box that sets its own line and no fill', () => {
      const layer = captionLayer(svgOf('B313{Γ}'));
      expect(layer).toMatch(/<g fill="#000000"><path stroke="#000000" stroke-width="0\.2955" fill="none" d="M[^"]*z"\/><\/g>/);
    });

    it('draws the box with a line as thin for the caption size as an inline text\'s box is for its own', () => {
      // 0.5 for the built-in letter size, so 0.5 * 5 / (2048 / 356) at size 5
      expect(captionLayer(svgOf('[caption-size=5]||B313{Γ}'))).toContain('stroke-width="0.4346" fill="none"');
      expect(captionLayer(svgOf('[stroke-width=1]||B313{Γ}'))).toContain('stroke-width="0.591" fill="none"');
    });

    it('stands the box on the baseline, at the caption size', () => {
      const [caption] = captionsOf(svgOf('B313{Γ}'));
      const scale = 3.4 / (2048 / 356);
      expect(caption.ink.maxY).toBeCloseTo(23.2524, 4);
      expect(caption.ink.maxY - caption.ink.minY).toBeCloseTo(4 * scale, 4);
      expect(caption.ink.maxX - caption.ink.minX).toBeCloseTo(2 * scale, 4);
      expect(centreOf(caption)).toBeCloseTo(4, 4);
    });

    it('writes letters and boxes of one caption in one group', () => {
      const layer = captionLayer(svgOf('[color=red]|B313{aΓ}'));
      expect(layer).toMatch(/<g fill="red"><path d="M[^"]*"\/><path stroke="red" stroke-width="0\.2955" fill="none" d="M[^"]*z"\/><\/g>/);
    });

    it('reports the letter once for the caption', () => {
      const warnings = new BlissSVGBuilder('B313{ΓaΓ}').warnings;
      expect(warnings.map((warning) => [warning.code, warning.source])).toEqual([['MISSING_LETTER_SHAPES', 'caption=ΓaΓ']]);
      expect(warnings[0].message).toBe('No letter shape for "Γ" in a caption: each is drawn as an empty box.');
    });

    it('reports nothing for a caption that is not drawn', () => {
      expect(codesOf('B313{Γ}/B291')).not.toContain('MISSING_LETTER_SHAPES');
    });
  });

  describe('when a caption is not drawn', () => {
    it.each(['B313{}', 'B313{ }', '[caption="  "]||B313'])('draws nothing and takes no row for the blank %s', (input) => {
      const svg = svgOf(input);
      expect(viewBoxOf(svg)).toBe('-0.75 -0.75 9.5 21.5');
      expect(svg).not.toContain('bliss-captions');
      expect(codesOf(input)).toEqual([]);
    });

    it('draws no caption written on a character', () => {
      expect(svgOf('B313{a}/B291')).not.toContain('bliss-captions');
    });

    it('draws no caption written on a word that holds no character', () => {
      expect(svgOf('B313//{hi}')).not.toContain('bliss-captions');
    });

    it('draws only the later caption when a counted one reaches a word that has its own', () => {
      const svg = svgOf('[caption-span=2]|B313{a}//B291{b}');
      const captions = captionsOf(svg);
      expect(captions).toHaveLength(1);
      expect(centreOf(captions[0])).toBeCloseTo(20, 4);
      expect(codesOf('[caption-span=2]|B313{a}//B291{b}')).toEqual(['MULTIPLE_CAPTIONS']);
    });

    it.each(['{}', '{ }'])('draws a counted caption over a later word whose own caption is the blank %s', (blank) => {
      const input = `[caption-span=2]|B313{a}//B291${blank}`;
      const captions = captionsOf(svgOf(input));
      expect(captions).toHaveLength(1);
      expect(centreOf(captions[0])).toBeCloseTo(12, 4);
      expect(codesOf(input)).toEqual([]);
    });

    it.each([
      '[caption-span=2]|B313{ }//B291{b}',
      '[caption-span=5]|B313{ }//B291',
      '[caption-span=5]|B313{}//B291',
    ])('reports nothing for the count of the blank caption in %s', (input) => {
      expect(codesOf(input)).toEqual([]);
    });

    it('still reports a count past the end of the line for a caption that is drawn', () => {
      expect(codesOf('[caption-span=5]|B313{a}//B291')).toEqual(['OUT_OF_RANGE_CAPTION_SPAN']);
    });

    it('keeps a blank caption and its count in a save', () => {
      const input = '[caption-span=2]|B313{a}//B291{ }';
      expect(new BlissSVGBuilder(input).toString()).toBe(input);
    });

    it('draws no caption the option refuses', () => {
      expect(svgOf('[caption]|B313')).not.toContain('bliss-captions');
    });
  });

  describe('when a caption has spaces at its ends or a line break', () => {
    it('draws it as it draws the caption without the spaces', () => {
      expect(captionLayer(svgOf('B313{ hi }'))).toBe(captionLayer(svgOf('B313{hi}')));
    });

    it('draws a line break as a space', () => {
      expect(captionLayer(svgOf('B313{a\nb}'))).toBe(captionLayer(svgOf('B313{a b}')));
    });

    it('does not draw or count a line break at an end', () => {
      expect(captionLayer(svgOf('B313{hi\n}'))).toBe(captionLayer(svgOf('B313{hi}')));
    });

    it('counts a no-break space at an end, which moves the letters off the centre', () => {
      const [caption] = captionsOf(svgOf(`B313{hi${String.fromCharCode(0xA0)}}`));
      expect(centreOf(caption)).toBeLessThan(3.9);
    });
  });

  describe('when a caption is counted over several words', () => {
    it('centres it between its first word\'s left and its last word\'s right', () => {
      const [caption] = captionsOf(svgOf('[caption-span=2]|B313{hi}//B291//B313'));
      expect(centreOf(caption)).toBeCloseTo(12, 4);
    });

    it('covers the words that exist when the count runs past the last', () => {
      const [caption] = captionsOf(svgOf('B313//[caption-span=5]|B291{hi}//B313'));
      expect(centreOf(caption)).toBeCloseTo(28, 4);
    });

    it('counts a word it reaches when it asks whether a symbol is in the way', () => {
      const [caption] = captionsOf(svgOf('[caption-offset=-4]||[caption-span=2]|B313{a}//B604'));
      expect(baselineOf(caption, 'a')).toBeCloseTo(23.2524, 4);
    });
  });

  describe('when a caption is given as a transient option', () => {
    it('draws a caption for the whole line and saves none', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.setTransientOptions({ caption: 'hi' });
      expect(builder.svgCode).toBe(svgOf('[caption=hi]||B313'));
      expect(builder.toString()).toBe('B313');
    });

    it('draws a caption on a word and saves none', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.group(0).setTransientOptions({ caption: 'hi' });
      expect(builder.svgCode).toBe(svgOf('B313{hi}'));
      expect(builder.toString()).toBe('B313');
      expect(builder.toJSON().groups[0].options).toBeUndefined();
    });

    it('reports a transient count that runs past the last word', () => {
      const builder = new BlissSVGBuilder('B313{hi}');
      builder.group(0).setTransientOptions({ captionSpan: 3 });
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['OUT_OF_RANGE_CAPTION_SPAN']);
    });
  });

  describe('when a caption value is too large for a picture to carry', () => {
    const overflowOf = (input) => new BlissSVGBuilder(input).warnings
      .filter((warning) => warning.code === 'OUT_OF_RANGE_COMPUTED_GEOMETRY').map((warning) => warning.source);

    it.each([
      ['[caption-size=1e308]||B313{hi}', 'caption-size'],
      ['[caption-offset=1e308]||B313{hi}', 'caption-offset'],
      ['[caption-size=1e308]|B313{hi}', 'caption-size'],
      ['[caption-offset=1e308]|B313{hi}', 'caption-offset'],
    ])('draws %s as it draws the caption with no such value, and names %s', (input, name) => {
      expect(new BlissSVGBuilder(input).svgCode).toBe(svgOf('B313{hi}'));
      expect(overflowOf(input)).toEqual([name]);
    });

    it('drops a size no letter can be drawn at, even where the picture\'s own numbers would hold', () => {
      // note: with a written svg-height every number of the root is finite at
      // this size, and the letters alone are not
      const input = '[caption-size=1e308;svg-height=100]||B313{i}';
      expect(new BlissSVGBuilder(input).svgCode).toBe(svgOf('B313{i}'));
      expect(overflowOf(input)).toEqual(['caption-size, svg-height']);
    });

    it('names a value written on a word once, next to the picture\'s', () => {
      expect(overflowOf('[margin=1e308]||[caption-size=5]|B313{hi}//[caption-size=4]|B291{x}')).toEqual(['margin, caption-size']);
    });

    it.each([
      '[caption-size=1.7e308]||B313{ΓΓΓΓΓΓΓΓ}//B291',
      '[caption-size=1e308;svg-height=100]||B313{aΓ}',
      '[caption-size=3e307;svg-height=100;crop=auto]||B313{a b}',
      '[caption-size=1e308;caption=ΓΓ;min-width=40;center;svg-height=10]||',
      '[crop-left=auto;crop-right=auto]||[caption-size=1.7e308]|B313{hi}',
      '[stroke-width=1e308]||B313{Γ}',
      '[stroke-width=1.7e308]||[caption=Γ]|B313',
    ])('writes no number that is none into the picture of %s', (input) => {
      expect(new BlissSVGBuilder(input).svgCode).not.toMatch(/NaN|Infinity/);
    });

    it('reports a letter with no shape once, not once for each size it was laid out at', () => {
      expect(codesOf('[caption-size=1e308]||B313{Γ}').filter((code) => code === 'MISSING_LETTER_SHAPES')).toHaveLength(1);
    });

    it('keeps the value where it was written', () => {
      const input = '[caption-size=1e308]||B313{hi}';
      expect(new BlissSVGBuilder(input).toString()).toBe(input);
    });
  });

  describe('when a save is read back', () => {
    it.each([
      'B313{hi}//B291{there}',
      '[caption=all;caption-position=top]||[caption-size=5]|B313{hi}//B291',
      '[caption-span=2]|B313{a long caption here}//B291',
    ])('draws %s the same from its text and from its object', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toJSON()).svgCode).toBe(builder.svgCode);
    });
  });
});
