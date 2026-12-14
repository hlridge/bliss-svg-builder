import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { scanRegions, fitsShortForm, closesWithCaption } from '../src/lib/bliss-text-scanner.js';
import { optionBracketsOf, isComparable } from './utils/option-bracket-oracle.js';
import { SEED } from './utils/property-arbitraries.js';

/**
 * Pins the region scanner's laws over GENERATED strings. This file uses
 * property-based testing (fast-check); a fixed seed and fixed run counts make
 * it a deterministic gate, and a failure prints a shrunk counterexample.
 *
 * Covers:
 * - `fitsShortForm` is true exactly when the content, written between its
 *   marks, comes back as one region of that kind holding that content.
 * - Content that fits also comes back whole in every place a text or a caption
 *   can stand: before `/`, `//`, a caption block, and for a text before `;`,
 *   `^` and `:`, where a character starts and where a part does (after a
 *   single `;`, and behind the `>` of a part bracket).
 * - `closesWithCaption`: a block it accepts after a text comes back as the
 *   last region and leaves every region of that text as it was; after a plain
 *   code it answers what `fitsShortForm` answers.
 * - Regions never overlap and come back in input order.
 * - Option brackets are found exactly as the parser's rule written out by hand finds
 *   them, on strings where no text or caption can open.
 *
 * Does NOT cover:
 * - The written examples of every rule, see `bliss-text-scanner.rules.test.js`.
 * - What a save writes for content that does not fit, see
 *   `BlissSVGBuilder.caption-saves.property.test.js`.
 */

const SHORT_FORM_RUNS = 2000;
const BRACKET_RUNS = 5000;

const stringOver = (alphabet, maxLength) =>
  fc.array(fc.constantFrom(...alphabet), { maxLength }).map((characters) => characters.join(''));

const contentArb = stringOver(['{', '}', '!', '/', ';', '^', ':', '|', '[', ']', 'a', 'b', ' ', '\n'], 12);
const bracketStringArb = stringOver(['[', ']', '"', "'", ';', '|', '/', '=', '>', 'a', 'b', ' '], 24);

const regionsOfKind = (input, kind) => scanRegions(input)
  .filter((region) => region.kind === kind)
  .map((region) => region.content);

describe('bliss-text-scanner laws', { tags: ['@property'] }, () => {
  describe('when a caption is written in its short form', () => {
    it('fits exactly when it comes back as one caption region with the same content', () => {
      fc.assert(fc.property(contentArb, (content) => {
        const regions = scanRegions(`B313{${content}}`);
        const comesBack = regions.length === 1 && regions[0].kind === 'caption' && regions[0].content === content;
        expect(fitsShortForm('caption', content)).toBe(comesBack);
      }), { seed: SEED, numRuns: SHORT_FORM_RUNS });
    });

    it('comes back whole before a character, a word break and a second caption when it fits', () => {
      fc.assert(fc.property(contentArb, (content) => {
        fc.pre(fitsShortForm('caption', content));
        expect(regionsOfKind(`B313{${content}}/B291`, 'caption')).toEqual([content]);
        expect(regionsOfKind(`B313{${content}}//B291`, 'caption')).toEqual([content]);
        expect(regionsOfKind(`B313{${content}}{x}`, 'caption')).toEqual([content, 'x']);
      }), { seed: SEED, numRuns: SHORT_FORM_RUNS });
    });
  });

  describe('when a caption block is written after any text', () => {
    it('comes back as the last region and leaves the regions before it as they were, when it closes', () => {
      fc.assert(fc.property(contentArb, contentArb, (before, content) => {
        fc.pre(closesWithCaption(before, content));
        const written = `${before}{${content}}`;
        expect(scanRegions(written)).toEqual([
          ...scanRegions(before),
          { kind: 'caption', start: before.length, end: written.length, content },
        ]);
      }), { seed: SEED, numRuns: SHORT_FORM_RUNS });
    });

    it('answers what fitsShortForm answers after a plain code', () => {
      fc.assert(fc.property(contentArb, (content) => {
        expect(closesWithCaption('B313', content)).toBe(fitsShortForm('caption', content));
      }), { seed: SEED, numRuns: SHORT_FORM_RUNS });
    });
  });

  describe('when an inline text is written', () => {
    it('fits exactly when it comes back as one text region with the same content', () => {
      fc.assert(fc.property(contentArb, (content) => {
        const regions = scanRegions(`!${content}!`);
        const comesBack = regions.length === 1 && regions[0].kind === 'text' && regions[0].content === content;
        expect(fitsShortForm('text', content)).toBe(comesBack);
      }), { seed: SEED, numRuns: SHORT_FORM_RUNS });
    });

    it('comes back whole in every place a text can stand when it fits', () => {
      fc.assert(fc.property(contentArb, (content) => {
        fc.pre(fitsShortForm('text', content));
        for (const written of [`B313/!${content}!/B291`, `!${content}!;B81`, `!${content}!^`, `!${content}!:1,2`,
          `H;!${content}!`, `H;!${content}!:1,2`, `[c=1]>!${content}!`, `>!${content}!`, `H;[c=1]>!${content}!;B81`]) {
          expect(regionsOfKind(written, 'text'), written).toEqual([content]);
        }
        expect(scanRegions(`!${content}!{x}`).map((region) => [region.kind, region.content]))
          .toEqual([['text', content], ['caption', 'x']]);
      }), { seed: SEED, numRuns: SHORT_FORM_RUNS });
    });
  });

  describe('when any string is scanned', () => {
    it('returns regions in input order that never overlap and hold what stands between their marks', () => {
      fc.assert(fc.property(contentArb, contentArb, (left, right) => {
        const input = `${left}/${right}`;
        let previousEnd = 0;
        for (const region of scanRegions(input)) {
          expect(region.start).toBeGreaterThanOrEqual(previousEnd);
          expect(region.end).toBeGreaterThan(region.start + 1);
          expect(region.content).toBe(input.slice(region.start + 1, region.end - 1));
          previousEnd = region.end;
        }
      }), { seed: SEED, numRuns: SHORT_FORM_RUNS });
    });
  });

  describe('when no text or caption can open', () => {
    it('finds the option brackets the rule written out by hand finds, no more and no fewer', () => {
      fc.assert(fc.property(bracketStringArb, (input) => {
        fc.pre(isComparable(input));
        expect(scanRegions(input).map((region) => [region.kind, region.start, region.end, region.content]))
          .toEqual(optionBracketsOf(input).map((bracket) => ['options', ...bracket]));
      }), { seed: SEED, numRuns: BRACKET_RUNS });
    });
  });
});
