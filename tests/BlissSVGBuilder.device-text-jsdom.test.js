// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { deviceRunMeasurer } from '../src/lib/bliss-text-measure.js';
import { WARNING_CODES } from '../src/lib/bliss-constants.js';

/**
 * Pins what a build does in a document that draws on a canvas but lays out no
 * text (jsdom with node-canvas, as a test runner or a server gives): the
 * device's own font is not asked, since nothing there could draw the `<text>`
 * it would write.
 *
 * Covers:
 * - The document and a working canvas are there, and still nothing measures.
 * - An inline text, a caption and a run of X letters are drawn letter by
 *   letter, with boxes and the warning, and no `<text>` element.
 *
 * Does NOT cover:
 * - A browser, see `tests/browser/`.
 * - Node without a document, which every other test file of the suite is.
 */

describe('BlissSVGBuilder device text in jsdom', () => {
  describe('when the document has a canvas but no text layout', () => {
    it('has a document and a canvas that reads pixels back', () => {
      const context = document.createElement('canvas').getContext('2d');
      context.fillRect(0, 0, 1, 1);
      expect(context.getImageData(0, 0, 1, 1).data[3]).toBe(255);
    });

    it('measures nothing', () => {
      expect(deviceRunMeasurer()).toBeNull();
    });

    it.each(['!Γεια!', 'B313{Γεια}', 'XΓεια'])('draws %s letter by letter, with boxes and the warning', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.svgCode).not.toContain('<text');
      expect(builder.svgCode.match(/h2v4h-2z|h[0-9.]+v[0-9.]+h-[0-9.]+z/g)).not.toBeNull();
      expect(builder.warnings.map((warning) => warning.code)).toEqual([WARNING_CODES.MISSING_LETTER_SHAPES]);
    });
  });
});
