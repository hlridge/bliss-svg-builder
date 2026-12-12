import { describe, it, expect, vi, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';

/**
 * Pins how many paths the letters of a picture are written as: neighbouring
 * filled paths with the same attributes are one path in `svgCode`.
 *
 * Covers:
 * - A text of built-in letters, and two such words side by side, as one
 *   filled path holding every letter's outline in the order written.
 * - What ends a filled path: a stroked symbol, a custom glyph drawn with
 *   lines, a box for a letter nothing can draw, a text element of the
 *   device's font.
 * - What keeps a letter in a path of its own: a colour or another attribute
 *   written for that letter alone.
 * - The outlined copies an ink background paints, joined by outline width.
 * - Neighbouring paths of lines, which stay as they are.
 *
 * Does NOT cover:
 * - Where a letter stands and what its outline is, see
 *   `BlissSVGBuilder.inline-text.test.js` and `bliss-text-run.test.js`.
 * - That the spellings of a word give one tree and one save, see
 *   `BlissSVGBuilder.letter-spellings.test.js`.
 * - `svgContent`, which is the content before this joining and before the
 *   empty paths are dropped.
 * - Pixels: the picture suite holds that joining moves none
 *   (`BlissSVGBuilder.visual-regression.e2e.test.js`).
 */

const device = vi.hoisted(() => ({ measurer: null }));
vi.mock('../src/lib/bliss-text-measure.js', async (importOriginal) => ({
  ...(await importOriginal()),
  deviceRunMeasurer: () => device.measurer,
}));

// A device that measures every text as 10 long with ink from 0.5 to 9.
const measureEveryText = (run) => ({
  text: run, lang: 'el', direction: 'ltr', trusted: true, advance: 10, inkLeft: 0.5, inkRight: 9,
});

const svgOf = (input) => new BlissSVGBuilder(input).svgCode;
// Every path of a picture in the order written: its attributes but the data,
// and the data.
const pathsOf = (svg) => [...svg.matchAll(/<path ([^>]*?) ?d="([^"]*)"\/>/g)]
  .map(([, attributes, data]) => ({ attributes, data }));
const attributesOf = (input) => pathsOf(svgOf(input)).map((path) => path.attributes);
const dataOf = (input) => pathsOf(svgOf(input)).map((path) => path.data);

const FILLED_BLACK = 'stroke="none" fill="#000000"';
const LINES = '';

afterEach(() => {
  device.measurer = null;
  BlissSVGBuilder.setTextDrawer(null);
});

describe('BlissSVGBuilder joined letter paths', () => {
  describe('when a text of built-in letters has no styling of its own', () => {
    it('writes the word as one filled path', () => {
      expect(attributesOf('!Karl!')).toEqual([FILLED_BLACK]);
    });

    it('holds every letter\'s outline in the order written', () => {
      // A colour of its own keeps a letter in a path of its own and moves nothing.
      const lettersApart = dataOf('[color=red]!K!/[color=blue]!a!/[color=red]!r!/[color=blue]!l!');
      expect(lettersApart).toHaveLength(4);
      expect(dataOf('!Karl!')).toEqual([lettersApart.join('')]);
    });

    it.each(['!K!/!a!/!r!/!l!', 'XKarl', 'XK/Xa/Xr/Xl'])('writes %s as the same one path', (spelling) => {
      expect(pathsOf(svgOf(spelling))).toEqual(pathsOf(svgOf('!Karl!')));
    });

    it('writes a word in the colour of the whole picture as one path in that colour', () => {
      expect(attributesOf('[color=red]||!Karl!')).toEqual(['stroke="none" fill="red"']);
    });
  });

  describe('when two words of letters stand side by side', () => {
    it('writes both words as one filled path', () => {
      const lettersApart = dataOf('[color=red]!Karl!//[color=blue]!Anna!');
      expect(lettersApart).toHaveLength(8);
      expect(pathsOf(svgOf('!Karl!//!Anna!'))).toEqual([{ attributes: FILLED_BLACK, data: lettersApart.join('') }]);
    });
  });

  describe('when something drawn with lines stands between letters', () => {
    it('writes a symbol, a letter, a symbol and a letter as four paths in that order', () => {
      expect(attributesOf('B313/!K!/B291/!a!')).toEqual([LINES, FILLED_BLACK, LINES, FILLED_BLACK]);
    });

    it('joins the letters after a symbol and leaves the symbol its path of lines', () => {
      expect(attributesOf('B313/!Karl!')).toEqual([LINES, FILLED_BLACK]);
    });

    it('ends the filled path at a custom glyph that is drawn with lines', () => {
      BlissSVGBuilder.define({
        JOINEDPATHS_TAU: { type: 'externalGlyph', getPath: (x, y) => `M${x},${y}h2v8h-2z`, width: 2, char: 'τ' },
      });
      expect(attributesOf('!ab!/JOINEDPATHS_TAU/!cd!')).toEqual([FILLED_BLACK, LINES, FILLED_BLACK]);
    });

    it('ends the filled path at the box of a letter nothing can draw', () => {
      const paths = pathsOf(svgOf('!ab!/!Kλ!/!cd!'));
      expect(paths.map((path) => path.attributes)).toEqual([FILLED_BLACK, LINES, FILLED_BLACK]);
      expect(paths[1].data).toMatch(/^M[\d.]+,12h2v4h-2z$/);
    });
  });

  describe('when a letter has styling of its own', () => {
    it('keeps a letter with a colour of its own in a path of its own', () => {
      const lettersApart = dataOf('[color=blue]!K!/[color=red]!a!/[color=blue]!r!/[color=red]!l!');
      expect(pathsOf(svgOf('!K!/[color=red]!a!/!rl!'))).toEqual([
        { attributes: FILLED_BLACK, data: lettersApart[0] },
        { attributes: 'stroke="none" fill="red"', data: lettersApart[1] },
        { attributes: FILLED_BLACK, data: lettersApart[2] + lettersApart[3] },
      ]);
    });

    // pins that the attributes are compared: these three paths stand side by
    // side with nothing between them, and only the last two letters share theirs
    it('keeps a letter apart whose path carries an attribute its neighbours do not', () => {
      expect(attributesOf('!K!/[vector-effect=non-scaling-stroke]!a!/!rl!')).toEqual([
        FILLED_BLACK,
        `vector-effect="non-scaling-stroke" ${FILLED_BLACK}`,
        FILLED_BLACK,
      ]);
    });

    it('joins letters that all carry the attribute of the whole picture', () => {
      expect(attributesOf('[vector-effect=non-scaling-stroke]||!Karl!'))
        .toEqual([`vector-effect="non-scaling-stroke" ${FILLED_BLACK}`]);
    });

    it('writes four letters each given the same colour by a bracket before the text as four paths', () => {
      expect(attributesOf('[color=red]!Karl!')).toEqual(Array(4).fill('stroke="none" fill="red"'));
    });
  });

  describe('when an ink background paints outlined copies of the letters', () => {
    it('joins the copies of one outline width and keeps another width apart', () => {
      const input = '[background=yellow;background-area=ink]|!Ka!//[background=yellow;background-area=ink;background-padding=1]|!rl!';
      expect(attributesOf(input)).toEqual([
        'stroke-width="0.8" fill="yellow"',
        'stroke-width="2" fill="yellow"',
        FILLED_BLACK,
      ]);
    });

    it('writes the copies with the outlines of the letters they lie under', () => {
      const [copies, letters] = dataOf('[background=yellow;background-area=ink]|!Karl!');
      expect(copies).toBe(letters);
      expect(letters).toBe(dataOf('!Karl!')[0]);
    });
  });

  describe('when another source draws a run', () => {
    it('writes a run the app\'s text drawer draws as the one path it drew, the built-in letters of the run in it', () => {
      BlissSVGBuilder.setTextDrawer(() => ({ path: 'M1,-2h3v2h-3z', advance: 5 }));
      const paths = pathsOf(svgOf('!ab!/!Γε!/!cd!'));
      expect(paths.map((path) => path.attributes)).toEqual([FILLED_BLACK]);
      expect(paths[0].data).toMatch(/^M[\d.]+,14h3v2h-3z$/);
    });

    it('joins a run the app\'s text drawer draws with the words of built-in letters beside it', () => {
      BlissSVGBuilder.setTextDrawer(() => ({ path: 'M1,-2h3v2h-3z', advance: 5 }));
      const paths = pathsOf(svgOf('!ab!//!Γε!//!cd!'));
      expect(paths.map((path) => path.attributes)).toEqual([FILLED_BLACK]);
      expect(paths[0].data.match(/h3v2h-3z/g)).toHaveLength(1);
      expect(paths[0].data).toContain(dataOf('!ab!')[0]);
    });

    it('writes a run the device\'s font draws as one text element, the built-in letters of the run in it', () => {
      device.measurer = (run, size) => (size === TEXT_EM_SIZE ? measureEveryText(run) : null);
      const svg = svgOf('!ab!/!Γε!/!cd!');
      expect(attributesOf('!ab!/!Γε!/!cd!')).toEqual([]);
      expect(svg.match(/<text [^>]*>[^<]*<\/text>/g)).toHaveLength(1);
      expect(svg).toMatch(/<text [^>]*>abΓεcd<\/text>/);
    });

    it('never joins letters across a text element of the device\'s font', () => {
      device.measurer = (run, size) => (size === TEXT_EM_SIZE ? measureEveryText(run) : null);
      const svg = svgOf('!ab!//!Γε!//!cd!');
      expect(attributesOf('!ab!//!Γε!//!cd!')).toEqual([FILLED_BLACK, FILLED_BLACK]);
      expect(svg).toMatch(/<path [^>]*\/><text [^>]*>Γε<\/text><path [^>]*\/>/);
    });
  });

  describe('when paths of lines stand side by side', () => {
    it('leaves them as two paths', () => {
      expect(attributesOf('B313/B291/[color=red]B313')).toEqual([LINES, LINES, LINES]);
    });

    // pins that only a path that states a fill is joined: these two paths of
    // lines carry the same attribute with nothing between them, and no picture
    // without a letter may change
    it('leaves them as two paths where both carry the same attribute', () => {
      const stamped = 'vector-effect="non-scaling-stroke"';
      expect(attributesOf('[vector-effect=non-scaling-stroke]||B313/B291/[color=red]B313'))
        .toEqual([stamped, stamped, stamped]);
    });

    it('drops the empty path a dot leaves before it', () => {
      expect(svgOf('B4/B313')).not.toContain('<path d=""/>');
    });
  });
});
