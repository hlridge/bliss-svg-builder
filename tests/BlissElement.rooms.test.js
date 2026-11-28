import { describe, it, expect } from 'vitest';
import { BlissElement } from '../src/lib/bliss-element.js';
import { BlissParser } from '../src/lib/bliss-parser.js';

/**
 * Pins the rooms a line gives its words: `giveRooms` on the root of an
 * element tree moves words apart so a stretch of them is as wide as asked,
 * and `lineSpan` says what stretch the whole line takes.
 *
 * Covers:
 * - A room on one word, on several words and on the whole line: where every
 *   word and space starts afterwards, the line's width and base width, and
 *   what each word keeps.
 * - A room no wider than its words, and widths that are no number.
 * - Rooms given a second time: the line is placed from the start again.
 * - The room and the reach of the first character's indicator.
 * - A line with no word.
 * - `lineSpan` with and without rooms; both members refused off the root.
 *
 * Does NOT cover:
 * - Which caption asks for which room, and the picture around it, see
 *   `BlissSVGBuilder.caption-rooms.test.js`.
 */

const lineOf = (input) => new BlissElement(BlissParser.parse(input));
const startsOf = (line) => line.snapshot().children.map((group) => group.x);
const measuresOf = (line) => [line.width, line.baseWidth];

describe('BlissElement rooms', () => {
  describe('when one word is given a room wider than it', () => {
    it('moves the word in by half of what it lacks, and what follows by all of it', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }] });
      // the word, the space after it, the next word
      expect(startsOf(line)).toEqual([6, 22, 28]);
    });

    it('widens the line and its base by what the word lacked', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }] });
      expect(measuresOf(line)).toEqual([36, 36]);
    });

    it('keeps the half after the last word of the line', () => {
      const line = lineOf('B291//B313');
      line.giveRooms({ spans: [{ from: 1, to: 1, width: 20 }] });
      expect(startsOf(line)).toEqual([0, 10, 22]);
      expect(measuresOf(line)).toEqual([36, 36]);
    });

    it('leaves the measures of the word itself as they are', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }] });
      const [word] = line.snapshot().children;
      expect([word.width, word.baseWidth, word.advanceX]).toEqual([8, 8, 10]);
    });

    it('counts the words as the line does, a space being none', () => {
      const line = lineOf('B313//B291//B313');
      line.giveRooms({ spans: [{ from: 2, to: 2, width: 20 }] });
      expect(startsOf(line)).toEqual([0, 10, 16, 26, 38]);
    });
  });

  describe('when several words are given one room', () => {
    it('moves them together, half of what they lack before the first and half after the last', () => {
      const line = lineOf('B313//B291//B313');
      line.giveRooms({ spans: [{ from: 0, to: 1, width: 40 }] });
      expect(startsOf(line)).toEqual([8, 18, 24, 42, 48]);
      expect(measuresOf(line)).toEqual([56, 56]);
    });
  });

  describe('when two rooms are given', () => {
    it('counts the gap between the words from room to room', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }, { from: 1, to: 1, width: 20 }] });
      expect(startsOf(line)).toEqual([6, 22, 34]);
      expect(measuresOf(line)).toEqual([48, 48]);
    });

    it('gives the same line whatever order they are listed in', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 1, to: 1, width: 20 }, { from: 0, to: 0, width: 14 }] });
      expect(startsOf(line)).toEqual([3, 16, 28]);
    });
  });

  describe('when a room is no wider than its words', () => {
    it.each([8, 3, 0, -5, NaN])('moves nothing for a width of %s', (width) => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width }], line: width });
      expect(startsOf(line)).toEqual([0, 10, 16]);
      expect(measuresOf(line)).toEqual([24, 24]);
    });
  });

  describe('when the whole line is given a width', () => {
    it('moves every word in by half of what the line lacks', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ line: 40 });
      expect(startsOf(line)).toEqual([8, 18, 24]);
      expect(measuresOf(line)).toEqual([40, 40]);
    });

    it('counts the rooms of its words as part of the line', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }], line: 50 });
      expect(startsOf(line)).toEqual([13, 29, 35]);
      expect(measuresOf(line)).toEqual([50, 50]);
    });

    it('measures the line from its first word to its last, and stands a space after them behind the room', () => {
      const line = lineOf('B313//B291//');
      line.giveRooms({ line: 40 });
      expect(startsOf(line)).toEqual([8, 18, 24, 42]);
    });

    it('counts the room of its last word as part of the line', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 1, to: 1, width: 20 }], line: 50 });
      expect(startsOf(line)).toEqual([7, 17, 29]);
      expect(measuresOf(line)).toEqual([50, 50]);
    });

    it('stands a space that ends the line behind the room, as a word\'s room does', () => {
      const line = lineOf('B313//');
      line.giveRooms({ line: 60 });
      expect(startsOf(line)).toEqual([26, 62]);
      expect(measuresOf(line)).toEqual([68, 68]);
      const ofTheWord = lineOf('B313//');
      ofTheWord.giveRooms({ spans: [{ from: 0, to: 0, width: 60 }] });
      expect(startsOf(ofTheWord)).toEqual([26, 62]);
    });

    it('leaves a space that starts the line where it stands, before the room', () => {
      // regression: the space moved in with the words and the line ended short of its room
      const line = lineOf('//B313');
      line.giveRooms({ line: 40 });
      expect(startsOf(line)).toEqual([0, 22]);
      expect(measuresOf(line)).toEqual([46, 46]);
      expect(line.lineSpan).toEqual({ left: 6, right: 46 });
    });

    it('keeps a space at each end outside the room', () => {
      const line = lineOf('//B313//');
      line.giveRooms({ line: 40 });
      expect(startsOf(line)).toEqual([0, 22, 48]);
      expect(measuresOf(line)).toEqual([54, 54]);
    });
  });

  describe('when the line has no word', () => {
    it('gives an empty line the width asked for', () => {
      const line = lineOf('');
      line.giveRooms({ line: 12 });
      expect(measuresOf(line)).toEqual([12, 12]);
      expect(line.lineSpan).toEqual({ left: 0, right: 12 });
    });

    it('leaves an empty line with no width where none is asked for', () => {
      const line = lineOf('');
      line.giveRooms({});
      expect(measuresOf(line)).toEqual([0, 0]);
    });

    it('widens a line of spaces to the width asked for and moves no space', () => {
      const line = lineOf('/SP/');
      line.giveRooms({ line: 12 });
      expect(startsOf(line)).toEqual([0]);
      expect(line.width).toBe(12);
    });

    it.each([3, NaN])('leaves a line of spaces as it is for a width of %s', (width) => {
      const line = lineOf('/SP/');
      const before = measuresOf(line);
      line.giveRooms({ line: width });
      expect(measuresOf(line)).toEqual(before);
    });

    it('leaves an empty line with no width for a width that is no number', () => {
      const line = lineOf('');
      line.giveRooms({ line: NaN });
      expect(measuresOf(line)).toEqual([0, 0]);
    });

    it('leaves a line of spaces that is already as wide', () => {
      const line = lineOf('/SP/');
      const before = line.width;
      line.giveRooms({ line: before });
      expect(line.width).toBe(before);
      expect(line.lineSpan).toEqual({ left: 0, right: before });
    });
  });

  describe('when rooms are given a second time', () => {
    it('places the line from where the words alone stand, not from the rooms before', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }], line: 50 });
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }] });
      expect(startsOf(line)).toEqual([6, 22, 28]);
      expect(measuresOf(line)).toEqual([36, 36]);
    });

    it('takes every room back when none is given', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }], line: 50 });
      line.giveRooms();
      expect(startsOf(line)).toEqual([0, 10, 16]);
      expect(measuresOf(line)).toEqual([24, 24]);
      expect(line.lineSpan).toEqual({ left: 0, right: 24 });
    });

    it('comes back from a room too wide for a number to hold', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: Infinity }] });
      expect(line.width).toBe(Infinity);
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }] });
      expect(startsOf(line)).toEqual([6, 22, 28]);
    });
  });

  describe('when the first character\'s indicator reaches left of it', () => {
    // B19 is 1 wide and its indicator 2, so the indicator reaches 0.5 past
    // each side, and the line starts 0.5 in to hold it.
    it('holds that reach inside a room wide enough for it', () => {
      const line = lineOf('B19;B97');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 30 }] });
      expect(startsOf(line)).toEqual([14.5]);
      expect(measuresOf(line)).toEqual([30, 30]);
    });

    it('still starts the line in by what a narrower room does not hold', () => {
      const line = lineOf('B19;B97');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 1.5 }] });
      // the room moves the word 0.25, the reach is 0.5, so 0.25 is still kept
      expect(startsOf(line)).toEqual([0.5]);
      expect(line.width).toBe(2);
    });

    it('starts the line in by the whole reach again once the room is taken back', () => {
      const line = lineOf('B19;B97');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 30 }] });
      line.giveRooms();
      expect(startsOf(line)).toEqual([0.5]);
      expect(measuresOf(line)).toEqual([2, 1]);
    });
  });

  describe('when the stretch of the whole line is read', () => {
    it('reaches from the start of the first word to the end of the last', () => {
      expect(lineOf('B313//B291').lineSpan).toEqual({ left: 0, right: 24 });
    });

    it('ends at the last word, not at a space after it', () => {
      expect(lineOf('B313//B291//').lineSpan).toEqual({ left: 0, right: 24 });
    });

    it('starts where the first word does when an indicator reaches left of it', () => {
      expect(lineOf('B19;B97//B313').lineSpan).toEqual({ left: 0.5, right: 17.5 });
    });

    it('ends at the base of the last word, short of an indicator that reaches past it', () => {
      expect(lineOf('B313//B19;B97').lineSpan).toEqual({ left: 0, right: 17 });
    });

    it('reaches over the room of its first word and of its last', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ spans: [{ from: 0, to: 0, width: 20 }, { from: 1, to: 1, width: 20 }] });
      expect(line.lineSpan).toEqual({ left: 0, right: 48 });
    });

    it('is the width the line was given', () => {
      const line = lineOf('B313//B291');
      line.giveRooms({ line: 40 });
      expect(line.lineSpan).toEqual({ left: 0, right: 40 });
    });
  });

  describe('when asked of an element that is not the line', () => {
    it('refuses with the name of the member', () => {
      const [word] = lineOf('B313').children;
      expect(() => word.giveRooms({ line: 40 })).toThrow('giveRooms can only be called on the root element (level 0)');
      expect(() => word.lineSpan).toThrow('lineSpan can only be called on the root element (level 0)');
    });
  });
});
