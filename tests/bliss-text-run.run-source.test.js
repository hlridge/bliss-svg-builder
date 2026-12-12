import { describe, it, expect, vi } from 'vitest';
import { layoutTextRun, textRunSourceOf } from '../src/lib/bliss-text-run.js';
import { TEXT_EM_SIZE } from '../src/lib/bliss-constants.js';

/**
 * Pins what `layoutTextRun` says drew a run, and how it lays out a stretch
 * of a longer run when it is told what draws that run.
 *
 * Covers:
 * - `textRunSourceOf`: the built-in shapes, the app's text drawer, the
 *   device's font, or letter by letter.
 * - A stretch of a run the drawer draws, of one the device draws and of one
 *   drawn letter by letter: each is drawn by what draws its run and asks
 *   nothing else.
 * - A stretch that holds no letter.
 *
 * Does NOT cover:
 * - Where the letters of a run stand, see
 *   `bliss-text-run.letter-places.test.js`.
 * - Which characters of a word are a run and which letters of it are drawn
 *   in one piece, see `BlissSVGBuilder.font-run-letters.test.js`.
 */

const ROOM = 2;
const barDrawer = () => vi.fn((text) => ({
  path: [...text].map((_, index) => `M${index * ROOM},0h1.5v-4h-1.5z`).join(''),
  advance: [...text].length * ROOM,
}));
const oneLetterDrawer = () => vi.fn((text) => ([...text].length === 1 ? barDrawer()(text) : null));
const barMeasurer = () => Object.assign(
  vi.fn((text) => ({ advance: [...text].length * ROOM, inkLeft: 0, inkRight: [...text].length * ROOM })),
  { advanceOf: vi.fn((text) => [...text].length * ROOM) },
);
const laidOut = (text, env, source = null) => layoutTextRun(text, TEXT_EM_SIZE, env, 0, source);
const askedOf = (fake) => fake.mock.calls.map(([text]) => text);

describe('layoutTextRun run source', () => {
  describe('when asked what drew a run of its own', () => {
    it('answers the built-in shapes for a run whose letters all have one', () => {
      expect(textRunSourceOf(laidOut('Karl', { drawer: barDrawer(), measurer: barMeasurer() }))).toBe('shapes');
    });

    it('answers the drawer for a run the app\'s text drawer draws whole', () => {
      expect(textRunSourceOf(laidOut('Kλ', { drawer: barDrawer(), measurer: barMeasurer() }))).toBe('drawer');
    });

    it('answers the device for a run the device\'s font draws whole', () => {
      expect(textRunSourceOf(laidOut('Kλ', { measurer: barMeasurer() }))).toBe('device');
    });

    it('answers letter by letter for a run nothing draws whole', () => {
      expect(textRunSourceOf(laidOut('Kλ', {}))).toBe('letters');
      expect(textRunSourceOf(laidOut('Kλ', { drawer: oneLetterDrawer() }))).toBe('letters');
    });
  });

  describe('when laying out a stretch of a run the drawer draws', () => {
    it('has the drawer draw the stretch whole, also where its letters all have a built-in shape', () => {
      const drawer = barDrawer();
      const layout = laidOut('Ka', { drawer }, 'drawer');
      expect(textRunSourceOf(layout)).toBe('drawer');
      expect(askedOf(drawer)).toContain('Ka');
      expect(layout.pieces.map((piece) => piece.kind)).toEqual(['path']);
    });
  });

  describe('when laying out a stretch of a run the device draws', () => {
    it('has the device draw the stretch and never asks the drawer', () => {
      const drawer = barDrawer();
      const measurer = barMeasurer();
      const layout = laidOut('λ', { drawer, measurer }, 'device');
      expect(textRunSourceOf(layout)).toBe('device');
      expect(layout.pieces.map((piece) => piece.kind)).toEqual(['device']);
      expect(drawer).not.toHaveBeenCalled();
    });
  });

  describe('when laying out a stretch of a run drawn letter by letter', () => {
    it('draws each letter by itself: nothing is asked for the stretch whole', () => {
      const drawer = barDrawer();
      const measurer = barMeasurer();
      const layout = laidOut('λμ', { drawer, measurer }, 'letters');
      expect(textRunSourceOf(layout)).toBe('letters');
      expect(askedOf(drawer)).toEqual(['λ', 'μ']);
      expect(measurer).not.toHaveBeenCalled();
    });

    it('draws a letter nothing draws as a box, also where the device could measure it', () => {
      const measurer = barMeasurer();
      const layout = laidOut('λ', { measurer }, 'letters');
      expect(layout.pieces.map((piece) => piece.kind)).toEqual(['box']);
      expect(layout.missing).toEqual(['λ']);
      expect(measurer).not.toHaveBeenCalled();
    });
  });

  describe('when the stretch holds no letter', () => {
    it.each(['drawer', 'device', 'letters'])('draws nothing and asks nothing where what draws the run is: %s', (source) => {
      const drawer = barDrawer();
      const measurer = barMeasurer();
      const layout = laidOut('', { drawer, measurer }, source);
      expect(layout.pieces).toEqual([]);
      expect(drawer).not.toHaveBeenCalled();
      expect(measurer).not.toHaveBeenCalled();
    });
  });
});
