import { describe, it, expect, vi } from 'vitest';
import { guardedTextDrawer } from '../src/lib/bliss-text-run.js';

/**
 * Pins `guardedTextDrawer`: the wrap around the function an app gave to draw
 * text with. Whatever that function does, the wrap answers a sound drawing or
 * null, and asks it once for each text at each size.
 *
 * Covers:
 * - A sound answer handed on: a path and an advance, and nothing else of the
 *   object the function answered.
 * - What counts as "cannot draw this text": a throw, an answer of the wrong
 *   shape, an advance that is no length, a path that cannot be measured or
 *   that reaches a number no picture carries.
 * - The memory: one call for each text at each size, also for a null.
 *
 * Does NOT cover:
 * - Where the layout asks a drawer, and what it does with the answer, see
 *   `bliss-text-run.test.js`.
 * - The builder asking the drawer for an inline text and a caption, see
 *   `BlissSVGBuilder.text-drawer.test.js`.
 */

const SQUARE = { path: 'M1,-2h3v2h-3z', advance: 5 };
const answering = (answer) => guardedTextDrawer(() => answer);

describe('bliss-text-run guarded drawer', () => {
  describe('when the function answers a sound drawing', () => {
    it('hands on the path and the advance', () => {
      expect(answering(SQUARE)('Γ', 3.4)).toEqual(SQUARE);
    });

    it('hands the function the text and the size it was asked for', () => {
      const drawer = vi.fn(() => SQUARE);
      guardedTextDrawer(drawer)('Γεια', 3.4);
      expect(drawer).toHaveBeenCalledWith('Γεια', 3.4);
    });

    it('hands on nothing else the answer holds', () => {
      expect(answering({ ...SQUARE, font: 'Any' })('Γ', 3.4)).toEqual(SQUARE);
    });

    it('takes a path that draws nothing, with the room it asks for', () => {
      expect(answering({ path: '', advance: 2 })(' ', 3.4)).toEqual({ path: '', advance: 2 });
    });

    it('takes an advance of 0', () => {
      expect(answering({ path: 'M0,0h1', advance: 0 })('Γ', 3.4)).toEqual({ path: 'M0,0h1', advance: 0 });
    });

    it('hands on a null as it is', () => {
      expect(answering(null)('Γ', 3.4)).toBeNull();
    });
  });

  describe('when the function fails', () => {
    it('answers null where it throws', () => {
      const drawer = guardedTextDrawer(() => { throw new Error('no font'); });
      expect(drawer('Γ', 3.4)).toBeNull();
    });

    it.each([
      ['nothing', undefined],
      ['a string', 'M0,0h1'],
      ['a number', 5],
      ['true', true],
      ['an array', ['M0,0h1', 1]],
      ['a promise', Promise.resolve(SQUARE)],
      ['a function that holds a path and an advance', Object.assign(() => null, SQUARE)],
      ['a path that is no string', { path: 5, advance: 1 }],
      ['a path held in an array', { path: ['M0,0h1'], advance: 1 }],
      ['no path', { advance: 1 }],
      ['no advance', { path: 'M0,0h1' }],
      ['an advance written as text', { path: 'M0,0h1', advance: '1' }],
      ['an advance that is no number', { path: 'M0,0h1', advance: NaN }],
      ['an endless advance', { path: 'M0,0h1', advance: Infinity }],
      ['an advance under 0', { path: 'M0,0h1', advance: -0.5 }],
      ['a path with an arc', { path: 'M0,0A1,1 0 0 1 2,2', advance: 2 }],
      ['a path that is no path data', { path: 'hello', advance: 2 }],
      ['a path that reaches a number no picture carries', { path: 'M0,0h1e999', advance: 2 }],
    ])('answers null for %s', (_label, answer) => {
      expect(answering(answer)('Γ', 3.4)).toBeNull();
    });
  });

  describe('when it is asked again', () => {
    it('asks the function once for a text at a size', () => {
      const drawer = vi.fn(() => SQUARE);
      const guarded = guardedTextDrawer(drawer);
      expect(guarded('Γ', 3.4)).toBe(guarded('Γ', 3.4));
      expect(drawer).toHaveBeenCalledTimes(1);
    });

    it('asks again for the same text at another size, and for another text', () => {
      const drawer = vi.fn(() => SQUARE);
      const guarded = guardedTextDrawer(drawer);
      guarded('Γ', 3.4);
      guarded('Γ', 5);
      guarded('ε', 3.4);
      expect(drawer.mock.calls).toEqual([['Γ', 3.4], ['Γ', 5], ['ε', 3.4]]);
    });

    it('tells a text that starts with a number from a size that ends with one', () => {
      const drawer = vi.fn((text) => ({ path: '', advance: text.length }));
      const guarded = guardedTextDrawer(drawer);
      expect(guarded('2 Γ', 1).advance).toBe(3);
      expect(guarded('Γ', 12).advance).toBe(1);
      expect(guarded(' Γ', 12).advance).toBe(2);
    });

    it('remembers a null, and a throw', () => {
      const silent = vi.fn(() => null);
      const guardedSilent = guardedTextDrawer(silent);
      guardedSilent('Γ', 3.4);
      guardedSilent('Γ', 3.4);
      expect(silent).toHaveBeenCalledTimes(1);
      const failing = vi.fn(() => { throw new Error('no font'); });
      const guardedFailing = guardedTextDrawer(failing);
      guardedFailing('Γ', 3.4);
      guardedFailing('Γ', 3.4);
      expect(failing).toHaveBeenCalledTimes(1);
    });

    it('keeps its memory to itself', () => {
      const drawer = vi.fn(() => SQUARE);
      guardedTextDrawer(drawer)('Γ', 3.4);
      guardedTextDrawer(drawer)('Γ', 3.4);
      expect(drawer).toHaveBeenCalledTimes(2);
    });
  });
});
