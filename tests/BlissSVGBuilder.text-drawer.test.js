import { describe, it, expect, vi } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { WARNING_CODES } from '../src/lib/bliss-constants.js';

/**
 * Pins the call that hands the builder a function to draw text with
 * (`BlissSVGBuilder.setTextDrawer`): what it takes, and that it changes no
 * picture while nothing asks the function yet.
 *
 * Covers:
 * - A function and `null` are taken; the call answers nothing.
 * - Anything else throws a `TypeError` that names what the call takes, and
 *   leaves the function given before in place.
 * - A picture with text in it is the same with and without a function given,
 *   and the function is not called.
 * - The warning code for letters nothing can draw exists and is reported by
 *   no build yet.
 *
 * Does NOT cover:
 * - Drawing text with the function given: nothing asks it yet.
 * - Inline text and captions themselves, see `BlissParser.inline-text.test.js`
 *   and `BlissSVGBuilder.caption-storage.test.js`.
 * - The call's presence on the built bundles, see
 *   `BlissSVGBuilder.public-surface.dist.test.js`.
 */

const TEXT_INPUTS = ['!Karl!', '!Γεια!', 'B313{Γεια}', 'Xhello-world', 'B313/!a b!'];
const drawOnce = () => ({ path: 'M0,0h1', advance: 1 });

describe('BlissSVGBuilder text drawer', () => {
  describe('when a function or null is handed over', () => {
    it('takes a function and answers nothing', () => {
      expect(BlissSVGBuilder.setTextDrawer(drawOnce)).toBeUndefined();
      BlissSVGBuilder.setTextDrawer(null);
    });

    it('takes null, also where no function was given before', () => {
      expect(BlissSVGBuilder.setTextDrawer(null)).toBeUndefined();
      expect(BlissSVGBuilder.setTextDrawer(null)).toBeUndefined();
    });

    it('takes an arrow function, a method and an async function alike', () => {
      const holder = { draw() { return null; } };
      for (const drawer of [() => null, holder.draw, async () => null]) {
        expect(() => BlissSVGBuilder.setTextDrawer(drawer)).not.toThrow();
      }
      BlissSVGBuilder.setTextDrawer(null);
    });
  });

  describe('when anything else is handed over', () => {
    it.each([
      ['nothing', undefined],
      ['a string', 'Arial'],
      ['a number', 12],
      ['true', true],
      ['false', false],
      ['an object that holds a function', { draw: drawOnce }],
      ['an array of functions', [drawOnce]],
      ['what a drawer answers', { path: 'M0,0h1', advance: 1 }],
    ])('throws a TypeError for %s', (_label, value) => {
      expect(() => BlissSVGBuilder.setTextDrawer(value)).toThrow(TypeError);
    });

    it('throws for a call with no argument', () => {
      expect(() => BlissSVGBuilder.setTextDrawer()).toThrow(TypeError);
    });

    it('says what the call takes', () => {
      expect(() => BlissSVGBuilder.setTextDrawer('Arial'))
        .toThrow('setTextDrawer(): the text drawer is a function, or null to take it away, and a string is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer([drawOnce]))
        .toThrow('and an array is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer({ draw: drawOnce }))
        .toThrow('and an object is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer()).toThrow('and undefined is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer(12)).toThrow('and a number is neither.');
      expect(() => BlissSVGBuilder.setTextDrawer(true)).toThrow('and a boolean is neither.');
    });
  });

  describe('when a function is given and a picture with text is built', () => {
    it.each(TEXT_INPUTS)('draws %s as it draws it with none given', (input) => {
      const without = new BlissSVGBuilder(input);
      BlissSVGBuilder.setTextDrawer(drawOnce);
      const withDrawer = new BlissSVGBuilder(input);
      BlissSVGBuilder.setTextDrawer(null);
      expect(withDrawer.svgCode).toBe(without.svgCode);
      expect(withDrawer.warnings).toEqual(without.warnings);
    });

    it('does not call the function', () => {
      // note: meant to change the day text is drawn with the function given;
      // until then no build may depend on what an app handed over
      const drawer = vi.fn(drawOnce);
      BlissSVGBuilder.setTextDrawer(drawer);
      for (const input of TEXT_INPUTS) new BlissSVGBuilder(input).svgCode;
      BlissSVGBuilder.setTextDrawer(null);
      expect(drawer).not.toHaveBeenCalled();
    });
  });

  describe('when nothing can draw a letter', () => {
    it('has a warning code of its own for it, reported by the inline text and by the caption that hold such a letter', () => {
      // pins the name: the union and the registry are compared with each
      // other elsewhere, so the code could leave both unnoticed
      expect(WARNING_CODES.MISSING_LETTER_SHAPES).toBe('MISSING_LETTER_SHAPES');
      const reporting = TEXT_INPUTS.filter((input) =>
        new BlissSVGBuilder(input).warnings.some((warning) => warning.code === 'MISSING_LETTER_SHAPES'));
      expect(reporting).toEqual(['!Γεια!', 'B313{Γεια}']);
    });
  });
});
