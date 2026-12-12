import { describe, it, expect, vi } from 'vitest';
import { layoutTextRun, textRunPaths, textRunDeviceText } from '../src/lib/bliss-text-run.js';
import { deviceTextElement } from '../src/lib/bliss-text-measure.js';
import { pathInkBounds } from '../src/lib/bliss-path-bounds.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';
import { alphabetData, textOnlyLetterShapes, textOnlyKerning } from '../src/external-font-data/liberation-sans-svg-path-data.js';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';

/**
 * Pins `layoutTextRun`: where each letter of a run of text is drawn, and with
 * what, in the order built-in shapes, the app's text drawer, the device's own
 * font, boxes. Positions are along the run from 0, the baseline at y 0.
 *
 * Covers:
 * - Built-in letters laid out as a run of X letters is: the same shapes, the
 *   same distances, kerned by the first letter's rule for the second.
 * - The space as a letter with no ink; tabs and line breaks drawn as spaces.
 * - A letter with no built-in shape: the drawer asked for the whole run, then
 *   the measurer, then letter by letter with a box where nothing draws it.
 * - The spacing next to a box or a drawer's piece (ink to ink).
 * - What the run reports: its ink edges, its advance, whether it descends,
 *   which letters went missing.
 * - The same layout at another size.
 *
 * Does NOT cover:
 * - The character an inline text becomes, see
 *   `BlissSVGBuilder.inline-text.test.js`.
 * - What a real drawer or a real browser answers (later work); the drawers
 *   and the measurer here are fakes.
 */

// The room between the boxes of two letters with no letter spacing given: the
// font's own, which is the two cuts a letter's box is narrower than its font
// width by (136 font units each, 356 to a grid unit).
const GAP = 272 / 356;
const widthOf = (char) => (alphabetData[`X${char}`] ?? textOnlyLetterShapes[`X${char}`]).width;
const inkOf = ({ d, x }) => {
  const box = pathInkBounds(d);
  return { left: x + box.minX, right: x + box.maxX, top: box.minY, bottom: box.maxY };
};
const run = (text, env) => layoutTextRun(text, TEXT_EM_SIZE, env);

// What a measurer answers for a text whose ink fills its whole length.
const measured = (advance, more = {}) => ({ advance, inkLeft: 0, inkRight: advance, ...more });
// A letter is one outline or several, each starting at an `M` of its own. The
// letters of a word are drawn as one path, so the drawing and the run are
// compared outline by outline.
const outlinesOf = (d) => d.split(/(?=M)/);
const outlineInks = (pieces) => pieces.flatMap(({ d, x }) => outlinesOf(d).map((outline) => inkOf({ d: outline, x })));
const xLetterInks = (input) =>
  [...new BlissSVGBuilder(input).svgCode.matchAll(/fill="#000000" d="([^"]*)"/g)]
    .flatMap(([, d]) => outlinesOf(d)).map(pathInkBounds);
const gammaDrawer = (text) => (text === 'Γ' ? { path: 'M1,-4h2v4h-2z', advance: 4 } : null);

describe('layoutTextRun', () => {
  describe('when every letter has a built-in shape', () => {
    it('draws one path for each letter of Karl', () => {
      expect(run('Karl').pieces.map((piece) => piece.kind)).toEqual(['path', 'path', 'path', 'path']);
    });

    it('keeps the distances between the inks that XKarl has', () => {
      const letters = xLetterInks('XKarl');
      const inks = outlineInks(run('Karl').pieces);
      // K, r and l are one outline each, a is two
      expect(letters).toHaveLength(5);
      expect(inks).toHaveLength(5);
      for (const index of [1, 2, 3, 4]) {
        expect(Math.abs((inks[index].left - inks[0].left) - (letters[index].minX - letters[0].minX))).toBeLessThan(0.00021);
        expect(Math.abs((inks[index].right - inks[0].left) - (letters[index].maxX - letters[0].minX))).toBeLessThan(0.00021);
      }
    });

    it('keeps the heights that XKarl has, measured from the baseline', () => {
      const letters = xLetterInks('XKarl');
      const inks = outlineInks(run('Karl').pieces);
      for (const index of [0, 1, 2, 3, 4]) {
        expect(Math.abs(inks[index].top + 16 - letters[index].minY)).toBeLessThan(0.00011);
        expect(Math.abs(inks[index].bottom + 16 - letters[index].maxY)).toBeLessThan(0.00011);
      }
    });

    it('starts each letter a letter gap after the one before', () => {
      const { pieces } = run('Karl');
      expect(pieces[0].x).toBe(0);
      expect(pieces[1].x).toBeCloseTo(widthOf('K') + GAP, 10);
      expect(pieces[2].x).toBeCloseTo(widthOf('K') + GAP + widthOf('a') + GAP, 10);
    });

    it('ends the advance at the last letter\'s own width', () => {
      const { pieces, advance } = run('Karl');
      expect(advance).toBeCloseTo(pieces[3].x + widthOf('l'), 10);
    });

    it('reports the ink edges of the run', () => {
      const layout = run('Karl');
      const inks = layout.pieces.map(inkOf);
      expect(layout.inkLeft).toBeCloseTo(inks[0].left, 4);
      expect(layout.inkRight).toBeCloseTo(inks[3].right, 4);
      expect(layout.inkLeft).toBeGreaterThan(0.1);
    });

    it('reports no missing letter', () => {
      expect(run('Karl').missing).toEqual([]);
    });

    it('does not ask the drawer or the measurer', () => {
      const drawer = vi.fn(() => ({ path: 'M0,0h1', advance: 1 }));
      const measurer = vi.fn(() => measured(9));
      expect(run('Karl 1.', { drawer, measurer }).pieces.every((piece) => piece.kind === 'path')).toBe(true);
      expect(drawer).not.toHaveBeenCalled();
      expect(measurer).not.toHaveBeenCalled();
    });
  });

  describe('when a pair of letters is kerned', () => {
    it('closes T and o by the rule T holds for o', () => {
      const rule = alphabetData.XT.kerningRules.o;
      expect(rule).toBeGreaterThan(0);
      expect(run('To').pieces[1].x).toBeCloseTo(widthOf('T') + GAP - rule, 10);
    });

    it('does not close o and T, a pair o holds no rule for', () => {
      expect(run('oT').pieces[1].x).toBeCloseTo(widthOf('o') + GAP, 10);
    });

    it('closes a letter and a full stop by the rule kept for text', () => {
      const rule = textOnlyKerning.T['.'];
      expect(rule).toBeGreaterThan(0);
      expect(run('T.').pieces[1].x).toBeCloseTo(widthOf('T') + GAP - rule, 10);
    });

    it('closes a space and the letter after it by the space\'s own rule', () => {
      const rule = textOnlyLetterShapes['X '].kerningRules.A;
      expect(rule).toBeGreaterThan(0);
      expect(run('a A').pieces[1].x).toBeCloseTo(widthOf('a') + GAP + widthOf(' ') + GAP - rule, 10);
    });
  });

  describe('when the text holds a space', () => {
    it('draws no piece for the space', () => {
      expect(run('a b').pieces).toHaveLength(2);
    });

    it('leaves a gap, the width of the space and a gap between the two letters', () => {
      const { pieces } = run('a b');
      expect(pieces[1].x - (pieces[0].x + widthOf('a'))).toBeCloseTo(GAP + widthOf(' ') + GAP, 10);
      expect(widthOf(' ')).toBeCloseTo(0.834, 3);
    });

    it('counts a space at the end as its width', () => {
      const plain = run('Hi');
      const spaced = run('Hi ');
      expect(spaced.inkRight).toBeCloseTo(plain.advance + GAP + widthOf(' '), 10);
      expect(spaced.advance).toBeCloseTo(spaced.inkRight, 10);
      expect(spaced.inkLeft).toBe(plain.inkLeft);
    });

    it('counts a space at the start from where it starts', () => {
      const spaced = run(' Hi');
      expect(spaced.inkLeft).toBe(0);
      expect(spaced.pieces[0].x).toBeCloseTo(widthOf(' ') + GAP, 10);
    });

    it('reports a run of spaces alone as their widths', () => {
      const layout = run('  ');
      expect(layout.pieces).toEqual([]);
      expect(layout.inkLeft).toBe(0);
      expect(layout.inkRight).toBeCloseTo(widthOf(' ') + GAP + widthOf(' '), 10);
      expect(layout.descends).toBe(false);
    });

    it.each([
      ['a tab', 'a\tb'], ['a line feed', 'a\nb'], ['a carriage return', 'a\rb'],
      ['a carriage return and line feed', 'a\r\nb'], ['a line separator', 'a b'],
      ['a next-line character', 'a\x85b'],
    ])('draws %s as one space', (name, text) => {
      expect(run(text)).toEqual(run('a b'));
    });

    it('draws a no-break space as a space, with the shapes at hand', () => {
      const drawer = vi.fn(() => null);
      const layout = run(`a${String.fromCharCode(0xA0)}b`, { drawer });
      expect(layout).toEqual(run('a b'));
      expect(drawer).not.toHaveBeenCalled();
    });

    it('draws two line feeds as two spaces', () => {
      expect(run('a\n\nb')).toEqual(run('a  b'));
    });
  });

  describe('when a letter has no built-in shape and nothing else draws it', () => {
    it('draws one box for it, on the baseline', () => {
      const layout = run('Γ');
      expect(layout.pieces).toEqual([{ kind: 'box', x: 0, width: 2, height: 4 }]);
      expect(layout.missing).toEqual(['Γ']);
      expect(layout.inkLeft).toBe(0);
      expect(layout.inkRight).toBe(2);
      expect(layout.advance).toBe(2);
    });

    it('draws the letters around it with their own shapes', () => {
      expect(run('aΓa').pieces.map((piece) => piece.kind)).toEqual(['path', 'box', 'path']);
    });

    it('starts the box a letter gap after the ink before it, and the next ink a gap after the box', () => {
      const { pieces } = run('aΓa');
      expect(pieces[1].x).toBeCloseTo(inkOf(pieces[0]).right + GAP, 4);
      expect(inkOf(pieces[2]).left).toBeCloseTo(pieces[1].x + 2 + GAP, 4);
    });

    it('puts a gap between two boxes', () => {
      expect(run('ΓΔ').pieces).toEqual([
        { kind: 'box', x: 0, width: 2, height: 4 }, { kind: 'box', x: 2 + GAP, width: 2, height: 4 },
      ]);
    });

    it('starts a box a gap after a space, and a space a gap after a box', () => {
      const { pieces, inkRight } = run('Γ Δ ');
      expect(pieces[1].x).toBeCloseTo(2 + GAP + widthOf(' ') + GAP, 10);
      expect(inkRight).toBeCloseTo(pieces[1].x + 2 + GAP + widthOf(' '), 10);
    });

    it('keeps the letter spacing between two built-in letters of the same run', () => {
      const { pieces } = run('ΓTo');
      expect(pieces[2].x - pieces[1].x).toBeCloseTo(widthOf('T') + GAP - alphabetData.XT.kerningRules.o, 10);
    });

    it('names each missing letter once, in reading order', () => {
      expect(run('Γεια Γα').missing).toEqual(['Γ', 'ε', 'ι', 'α']);
    });

    it('takes a letter and its combining marks as one letter', () => {
      // G with a combining ring above has no single code point to fall back on
      const layout = run('G̊');
      expect(layout.pieces).toHaveLength(1);
      expect(layout.missing).toEqual(['G̊']);
    });

    it('finds the built-in shape of a letter written with a combining mark', () => {
      // e + combining acute is the letter é
      const layout = run('é');
      expect(layout.missing).toEqual([]);
      expect(layout.pieces).toEqual(run('é').pieces);
    });

    it('takes an emoji joined from several as one letter', () => {
      const layout = run('👨‍👩‍👧');
      expect(layout.pieces).toHaveLength(1);
      expect(layout.missing).toEqual(['👨‍👩‍👧']);
    });
  });

  describe('when a text drawer is given', () => {
    it('draws the whole run with the path the drawer answers', () => {
      const drawer = vi.fn(() => ({ path: 'M1,-4h6v4h-6z', advance: 8 }));
      const layout = run('Γεια', { drawer });
      expect(drawer).toHaveBeenCalledExactlyOnceWith('Γεια', TEXT_EM_SIZE);
      expect(layout.pieces).toEqual([{ kind: 'path', d: 'M1,-4h6v4h-6z', x: 0 }]);
      expect(layout.advance).toBe(8);
      expect(layout.inkLeft).toBe(1);
      expect(layout.inkRight).toBe(7);
      expect(layout.missing).toEqual([]);
    });

    it('hands the drawer tabs and line breaks as spaces', () => {
      const drawer = vi.fn(() => ({ path: 'M0,0h1', advance: 1 }));
      run('Γ\tε\nα', { drawer });
      expect(drawer).toHaveBeenCalledWith('Γ ε α', TEXT_EM_SIZE);
    });

    it('takes the advance for the edges of a drawing with no ink', () => {
      const layout = run('　', { drawer: () => ({ path: '', advance: 5 }) });
      expect(layout.inkLeft).toBe(0);
      expect(layout.inkRight).toBe(5);
    });

    it('asks letter by letter when the drawer has no answer for the run', () => {
      const drawer = vi.fn(gammaDrawer);
      const layout = run('aΓa', { drawer });
      expect(drawer.mock.calls).toEqual([['aΓa', TEXT_EM_SIZE], ['Γ', TEXT_EM_SIZE]]);
      expect(layout.pieces.map((piece) => piece.kind)).toEqual(['path', 'path', 'path']);
      expect(layout.pieces[1].d).toBe('M1,-4h2v4h-2z');
      expect(layout.missing).toEqual([]);
    });

    it('starts the drawer\'s ink a letter gap after the ink before it, and the next ink a gap after it', () => {
      const { pieces } = run('aΓa', { drawer: gammaDrawer });
      const inks = pieces.map(inkOf);
      expect(inks[1].left).toBeCloseTo(inks[0].right + GAP, 4);
      expect(inks[2].left).toBeCloseTo(inks[1].right + GAP, 4);
    });

    it('ends the advance at the drawer\'s own for a last letter it drew', () => {
      const layout = run('aΓ', { drawer: gammaDrawer });
      expect(layout.advance).toBeCloseTo(layout.pieces[1].x + 4, 10);
    });

    it('draws a box for a letter the drawer has no answer for', () => {
      const layout = run('aΓΔ', { drawer: gammaDrawer });
      expect(layout.pieces.map((piece) => piece.kind)).toEqual(['path', 'path', 'box']);
      expect(layout.missing).toEqual(['Δ']);
    });

    it('does not ask again for a run of one letter', () => {
      const drawer = vi.fn(() => null);
      expect(run('Γ', { drawer }).pieces[0].kind).toBe('box');
      expect(drawer).toHaveBeenCalledExactlyOnceWith('Γ', TEXT_EM_SIZE);
    });

    it('asks once for a letter that comes twice', () => {
      const drawer = vi.fn(gammaDrawer);
      run('ΓaΓ', { drawer });
      expect(drawer.mock.calls.filter(([text]) => text === 'Γ')).toHaveLength(1);
    });
  });

  describe('when a measurer is given', () => {
    it('hands the run to the device as one piece of the measured length', () => {
      const measurer = vi.fn(() => measured(9.5));
      const layout = run('Γεια', { measurer });
      expect(measurer).toHaveBeenCalledExactlyOnceWith('Γεια', TEXT_EM_SIZE, 0);
      expect(layout.pieces).toEqual([{ kind: 'device', text: 'Γεια', x: 0, length: 9.5, size: TEXT_EM_SIZE, lang: '', direction: 'ltr' }]);
      expect(layout.advance).toBe(9.5);
      expect(layout.inkLeft).toBe(0);
      expect(layout.inkRight).toBe(9.5);
      expect(layout.missing).toEqual([]);
    });

    it('hands the device tabs and line breaks as spaces', () => {
      const measurer = vi.fn(() => measured(9.5));
      expect(run('Γ\tε\nα', { measurer }).pieces[0].text).toBe('Γ ε α');
      expect(measurer).toHaveBeenCalledExactlyOnceWith('Γ ε α', TEXT_EM_SIZE, 0);
    });

    it('comes after a drawer that answers', () => {
      const measurer = vi.fn(() => measured(9.5));
      const layout = run('Γ', { drawer: gammaDrawer, measurer });
      expect(layout.pieces[0].kind).toBe('path');
      expect(measurer).not.toHaveBeenCalled();
    });

    it('comes before the drawer is asked letter by letter', () => {
      const drawer = vi.fn(gammaDrawer);
      expect(run('aΓa', { drawer, measurer: () => measured(9.5) }).pieces.map((piece) => piece.kind)).toEqual(['device']);
      expect(drawer).toHaveBeenCalledExactlyOnceWith('aΓa', TEXT_EM_SIZE);
    });

    it('takes the ink edges the device measured, inside the length or outside it', () => {
      const inside = run('Γεια', { measurer: () => ({ advance: 9.5, inkLeft: 0.4, inkRight: 9.1 }) });
      expect([inside.advance, inside.inkLeft, inside.inkRight]).toEqual([9.5, 0.4, 9.1]);
      const outside = run('Γεια', { measurer: () => ({ advance: 9.5, inkLeft: -0.3, inkRight: 9.8 }) });
      expect([outside.advance, outside.inkLeft, outside.inkRight]).toEqual([9.5, -0.3, 9.8]);
    });

    it.each([
      ['a space first', ' Γε', 'ltr', [0, 9.1]],
      ['a space last', 'Γε ', 'ltr', [3.4, 9.5]],
      ['a space at both ends', ' Γε ', 'ltr', [0, 9.5]],
      ['a space inside only', 'Γ ε', 'ltr', [3.4, 9.1]],
      ['a no-break space first', `${String.fromCodePoint(0xA0)}Γε`, 'ltr', [0, 9.1]],
      ['a no-break space last', `Γε${String.fromCodePoint(0xA0)}`, 'ltr', [3.4, 9.5]],
      // A run from right to left starts at its right end.
      ['a space first in a run from right to left', ' Γε', 'rtl', [3.4, 9.5]],
      ['a space last in a run from right to left', 'Γε ', 'rtl', [0, 9.1]],
    ])('counts %s by its width, as it does among the built-in letters', (_, text, direction, edges) => {
      const layout = run(text, { measurer: () => ({ advance: 9.5, inkLeft: 3.4, inkRight: 9.1, direction }) });
      expect([layout.inkLeft, layout.inkRight]).toEqual(edges);
    });

    it('carries the language and the direction the run was measured in', () => {
      const [piece] = run('Γεια', { measurer: () => measured(9.5, { lang: 'el', direction: 'rtl' }) }).pieces;
      expect(piece).toMatchObject({ lang: 'el', direction: 'rtl' });
    });

    it('writes the text as the measurer says it measured it', () => {
      const [piece] = run('Γ?α', { measurer: () => measured(9.5, { text: 'Γ!α' }) }).pieces;
      expect(piece.text).toBe('Γ!α');
    });

    it('takes a run with no length', () => {
      expect(run('Γ', { measurer: () => measured(0) })).toMatchObject({ advance: 0, inkLeft: 0, inkRight: 0 });
    });

    it('goes on letter by letter where the device cannot measure the run', () => {
      const drawer = vi.fn(gammaDrawer);
      const layout = run('aΓε', { drawer, measurer: () => null });
      expect(layout.pieces.map((piece) => piece.kind)).toEqual(['path', 'path', 'box']);
      expect(layout.missing).toEqual(['ε']);
      expect(drawer.mock.calls.map(([text]) => text)).toEqual(['aΓε', 'Γ', 'ε']);
    });
  });

  describe('when a run the device draws is written', () => {
    const layout = layoutTextRun('Γεια', 3.4, { measurer: () => ({ advance: 9.5, inkLeft: 0.4, inkRight: 9.1, lang: 'el', direction: 'ltr' }) });

    it('writes one text element from the left end of the run, on its baseline', () => {
      expect(textRunDeviceText(layout, 12, 20, { fill: '#123456' })).toBe(deviceTextElement({
        text: 'Γεια', x: 12, y: 20, size: 3.4, lang: 'el', direction: 'ltr', advance: 9.5, fill: '#123456',
      }));
    });

    it('writes a piece from where the piece stands in its run', () => {
      const moved = { ...layout, pieces: layout.pieces.map((piece) => ({ ...piece, x: 3 })) };
      expect(textRunDeviceText(moved, 12, 20, { fill: '#123456' })).toContain('<text x="15" y="20" ');
    });

    it('hands on a line width to draw the letters with', () => {
      expect(textRunDeviceText(layout, 12, 20, { fill: 'red', outline: 0.5 })).toContain(' fill="red" stroke-width="0.5" ');
    });

    it('writes it as neither letter outlines nor boxes', () => {
      expect(textRunPaths(layout, 12, 20)).toEqual({ letters: '', boxes: '' });
    });

    it.each([['Karl'], ['Γ'], ['']])('writes nothing for %j, which no device draws', (text) => {
      expect(textRunDeviceText(run(text), 0, 0, { fill: '#000000' })).toBe('');
    });
  });

  describe('when asking whether the run descends', () => {
    it.each([
      ['Karl', false], ['1.', false], ['a b', false], ['XYZ-', false], ['', false],
      ['gypsy', true], ['a,', true], ['Q', true], ['(a)', true], ['ça', true],
      ['Γ', true], ['aΓ', true],
    ])('answers for %j: %s', (text, descends) => {
      expect(run(text).descends).toBe(descends);
    });

    it('answers the same whatever draws a letter with no built-in shape', () => {
      expect(run('Γ', { drawer: gammaDrawer }).descends).toBe(true);
      expect(run('Γ', { measurer: () => measured(3) }).descends).toBe(true);
    });
  });

  describe('when the text is empty', () => {
    it('draws nothing and takes no room', () => {
      expect(run('')).toEqual({
        pieces: [], letters: [], box: { left: 0, right: 0 }, advance: 0, inkLeft: 0, inkRight: 0, descends: false, missing: [],
      });
    });
  });

  describe('when the size is another', () => {
    it.each([['Karl To'], ['aΓa'], [' Hi ']])('lays %j out the same at half the size, at half the numbers', (text) => {
      const full = layoutTextRun(text, TEXT_EM_SIZE);
      const half = layoutTextRun(text, TEXT_EM_SIZE / 2);
      expect(half.pieces.map((piece) => piece.kind)).toEqual(full.pieces.map((piece) => piece.kind));
      full.pieces.forEach((piece, index) => expect(half.pieces[index].x).toBeCloseTo(piece.x / 2, 3));
      expect(half.advance).toBeCloseTo(full.advance / 2, 3);
      expect(half.inkLeft).toBeCloseTo(full.inkLeft / 2, 3);
      expect(half.inkRight).toBeCloseTo(full.inkRight / 2, 3);
      expect(half.descends).toBe(full.descends);
    });

    it('draws each letter at half its size', () => {
      const full = inkOf(layoutTextRun('K', TEXT_EM_SIZE).pieces[0]);
      const half = inkOf(layoutTextRun('K', TEXT_EM_SIZE / 2).pieces[0]);
      expect(half.right - half.left).toBeCloseTo((full.right - full.left) / 2, 3);
      expect(half.top).toBeCloseTo(full.top / 2, 3);
    });

    it('draws a box at half its size', () => {
      expect(layoutTextRun('Γ', TEXT_EM_SIZE / 2).pieces).toEqual([{ kind: 'box', x: 0, width: 1, height: 2 }]);
    });

    it('asks the drawer for that size, for the run and for a letter', () => {
      const drawer = vi.fn(() => null);
      layoutTextRun('aΓ', 3, { drawer });
      expect(drawer.mock.calls).toEqual([['aΓ', 3], ['Γ', 3]]);
    });

    it('asks the measurer for that size', () => {
      const measurer = vi.fn(() => measured(2));
      layoutTextRun('Γ', 3, { measurer });
      expect(measurer).toHaveBeenCalledExactlyOnceWith('Γ', 3, 0);
    });
  });
});
