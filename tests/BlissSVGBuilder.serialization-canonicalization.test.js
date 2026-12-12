import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins the two canonicalization rules toString() applies: a space run is
 * spelled one space at a time, and a run of single outlined external letters
 * is re-collapsed into the compact `Xword` shorthand it was written as.
 *
 * The shared principle: within a uniform run the serializer emits the same
 * compact shorthand the parser accepts, and a run stays explicit only where an
 * element diverges (a non-default space; a per-element option, coordinate,
 * head marker or composition boundary). Neither rule changes what renders.
 *
 * Covers:
 * - A space run that mixes default and non-default spaces, spelled per space.
 * - Uniform space runs (all default, all non-default) emitting what they
 *   already did.
 * - The punctuation boundary, where QSP is the default and TSP is the
 *   divergence, so the two spellings swap roles; before a word that mixes
 *   punctuation with another character, TSP stays the default.
 * - A run of single external letters collapsing back to `Xword`, including
 *   behind a kerning marker and under a word-level `;;` overlay.
 * - Every element that keeps a run explicit: a coordinate, an option bracket at
 *   glyph or part scope, a head marker, a kerning marker mid-run, a word break,
 *   a non-letter neighbour, and a multi-letter text-fallback glyph.
 * - Byte-identical SVG after a toString() round trip for every row above.
 *
 * Does NOT cover:
 * - How a space run is GROUPED into composition.children, see
 *   `BlissSVGBuilder.space-grouping.test.js`.
 * - Which space code `//` resolves to, see
 *   `BlissParser.space-resolution.test.js`.
 * - Space-glyph advance widths, see `BlissSVGBuilder.space-glyphs.test.js`.
 * - X-run EXPANSION at parse time (the inverse of the collapse here), see
 *   `BlissParser.x-codes.test.js`.
 * - Object-authored adjacent space groups, see
 *   `BlissSVGBuilder.empty-content-serialization.test.js`.
 * - What the internal text-fallback routing key means, which the same issue
 *   settled by reading `XTXT_<letters>` as the letters it names when every one
 *   of them has an outline, see `BlissSVGBuilder.text-fallback.test.js`.
 *
 * @issue: #19
 */

const serialized = (input) => new BlissSVGBuilder(input).toString();

// A canonicalization may only change the SPELLING, never the picture. Reported
// as two named fields rather than one boolean so a failure names which half
// broke, instead of "expected true to be false".
const roundTrip = (input) => {
  const builder = new BlissSVGBuilder(input);
  const reparsed = new BlissSVGBuilder(builder.toString());
  return {
    samePicture: reparsed.svgCode === builder.svgCode,
    settled: reparsed.toString() === builder.toString(),
  };
};
const INTACT = { samePicture: true, settled: true };

describe('BlissSVGBuilder serialization canonicalization', () => {

  describe('when a space run mixes default and non-default spaces', () => {
    it('spells the default spaces as slashes and only the divergent one explicitly', () => {
      expect(serialized('H//QSP/H')).toBe('H//QSP/H');
      expect(serialized('H///QSP/H')).toBe('H///QSP/H');
      expect(serialized('H/QSP//H')).toBe('H/QSP//H');
    });

    it('spells a divergent space in the middle of a run without expanding its neighbours', () => {
      expect(serialized('H/TSP/QSP/TSP/H')).toBe('H//QSP//H');
    });

    it('renders the same picture and settles after one cycle', () => {
      expect(roundTrip('H//QSP/H')).toEqual(INTACT);
      expect(roundTrip('H/TSP/QSP/TSP/H')).toEqual(INTACT);
      expect(roundTrip('H/QSP//H')).toEqual(INTACT);
    });
  });

  describe('when a space run is uniform', () => {
    it('collapses an all-default run to slashes', () => {
      expect(serialized('H/TSP/H')).toBe('H//H');
      expect(serialized('H/TSP/TSP/H')).toBe('H///H');
      expect(serialized('H////H')).toBe('H////H');
    });

    it('writes an all-divergent run out in full', () => {
      expect(serialized('H/QSP/H')).toBe('H/QSP/H');
      expect(serialized('H/QSP/QSP/H')).toBe('H/QSP/QSP/H');
    });

    it('keeps the separator that spells a space at the edges of the string', () => {
      // pins both halves of the edge trim: a slash next to ANOTHER slash is the
      // space itself and stays, while the one next to an explicit code has
      // nothing left to separate and goes. Dropping either half loses a space.
      expect(serialized('//H')).toBe('//H');
      expect(serialized('H//')).toBe('H//');
      expect(serialized('//QSP/H')).toBe('//QSP/H');
      expect(serialized('H/QSP//')).toBe('H/QSP//');
    });

    it('drops the separator that would have nothing to separate at an edge', () => {
      expect(serialized('/QSP/H')).toBe('QSP/H');
      expect(serialized('/QSP//H')).toBe('QSP//H');
      expect(serialized('H//QSP')).toBe('H//QSP');
      expect(roundTrip('//H')).toEqual(INTACT);
      expect(roundTrip('H//')).toEqual(INTACT);
      expect(roundTrip('/QSP//H')).toEqual(INTACT);
    });

    it('keeps a run that a ZSA splits uniform on both sides', () => {
      // ZSA is content, not a space, so it ends one run and starts another.
      expect(serialized('H/TSP/ZSA/TSP/H')).toBe('H//ZSA//H');
      expect(serialized('H/TSP/ZSA/QSP/H')).toBe('H//ZSA/QSP/H');
    });
  });

  describe('when the space run precedes punctuation', () => {
    it('treats QSP as the default and TSP as the divergence', () => {
      // B4 shrinks the preceding word space, which makes QSP the default there.
      expect(serialized('H/QSP/B4')).toBe('H//B4');
      expect(serialized('H/TSP/B4')).toBe('H/TSP/B4');
    });

    it('spells a mixed run against the punctuation default', () => {
      expect(serialized('H/QSP/TSP/B4')).toBe('H//TSP/B4');
      expect(serialized('H/TSP/QSP/B4')).toBe('H/TSP//B4');
    });

    it('collapses an all-QSP run before punctuation', () => {
      expect(serialized('H/QSP/QSP/B4')).toBe('H///B4');
      expect(roundTrip('H/QSP/TSP/B4')).toEqual(INTACT);
      expect(roundTrip('H/TSP/QSP/B4')).toEqual(INTACT);
    });

    it('counts a ZSA before the full stop as part of the word, so the ordinary space stays `//`', () => {
      // pins ZSA counted as content in the word after a run, as the parser
      // counts it
      expect(serialized('B291//ZSA/B4')).toBe('B291//ZSA/B4');
      expect(roundTrip('B291//ZSA/B4')).toEqual(INTACT);
    });

    it('keeps TSP the default before a word that mixes punctuation with another character', () => {
      // pins the `every` where the builder judges a stored space (the parser's
      // twin is pinned in BlissParser.space-resolution.test.js): with `some`
      // the default space reads as diverging and is written out
      expect(serialized('H//B4/H')).toBe('H//B4/H');
      expect(serialized('H/QSP/B4/H')).toBe('H/QSP/B4/H');
      expect(roundTrip('H//B4/H')).toEqual(INTACT);
    });
  });

  describe('when consecutive glyphs are single outlined external letters', () => {
    it('re-collapses the run into one text, the compact spelling of its letters', () => {
      expect(serialized('XBlissary')).toBe('!Blissary!');
      expect(serialized('Xhello')).toBe('!hello!');
      expect(serialized('Xab')).toBe('!ab!');
    });

    it('collapses a run written out letter by letter', () => {
      expect(serialized('Xa/Xb')).toBe('!ab!');
      expect(serialized('Xa/Xb/Xc')).toBe('!abc!');
    });

    it('leaves a single letter alone', () => {
      expect(serialized('XB')).toBe('!B!');
      expect(serialized('XB/B291')).toBe('!B!/B291');
    });

    it('collapses behind a kerning marker, which is its own segment', () => {
      expect(serialized('RK:3/Xab')).toBe('RK:3/!ab!');
      expect(serialized('AK:2/Xab')).toBe('AK:2/!ab!');
    });

    it('collapses under a word-level indicator overlay', () => {
      expect(serialized('Xab;;B81')).toBe('!ab!;;B81');
    });

    it('renders the same picture and settles after one cycle', () => {
      expect(roundTrip('XBlissary')).toEqual(INTACT);
      expect(roundTrip('Xa/Xb/Xc')).toEqual(INTACT);
      expect(roundTrip('RK:3/Xab')).toEqual(INTACT);
      expect(roundTrip('Xab;;B81')).toEqual(INTACT);
    });
  });

  describe('when a member of an external-letter run carries its own decoration', () => {
    it('keeps a run explicit around a coordinate', () => {
      expect(serialized('Xa:1,2/Xb')).toBe('!a!:1,2/!b!');
      expect(serialized('Xa/Xb:1,2')).toBe('!a!/!b!:1,2');
    });

    it('keeps a run explicit around an option bracket at either scope', () => {
      // A glyph-scope bracket rides the FIRST expanded letter, so the written
      // `[color=red]Xab` is not the same statement as an undecorated run.
      expect(serialized('[color=red]Xab')).toBe('[color=red]!a!/!b!');
      expect(serialized('Xa/[color=red]>Xb')).toBe('!a!/[color=red]>!b!');
    });

    it('keeps a marked letter out of the text after it, and ends a text at the letter it marks', () => {
      expect(serialized('Xa^/Xb')).toBe('!a!^/!b!');
      expect(serialized('Xa/Xb^')).toBe('!ab!^');
    });

    it('collapses the letters either side of a marked one, but not through it', () => {
      // pins that the collapse reads the segments AFTER the marker is stamped
      // on: run it earlier and a marked letter would be folded into a text,
      // which carries a `^` for its last letter only
      expect(serialized('Xa^/Xb/Xc')).toBe('!a!^/!bc!');
      expect(serialized('Xa/Xb/Xc^')).toBe('!abc!^');
      expect(serialized('Xa/Xb^/Xc')).toBe('!ab!^/!c!');
      expect(roundTrip('Xa^/Xb/Xc')).toEqual(INTACT);
    });

    it('keeps a run explicit around a kerning marker written inside it', () => {
      expect(serialized('Xa/RK:3/Xb')).toBe('!a!/RK:3/!b!');
    });
  });

  describe('when an external-letter run meets a boundary', () => {
    it('stops at a word break', () => {
      expect(serialized('Xa//Xb')).toBe('!a!//!b!');
      expect(serialized('Xab//Xcd')).toBe('!ab!//!cd!');
    });

    it('stops at a glyph that is not an external letter', () => {
      expect(serialized('Xa/B291/Xb')).toBe('!a!/B291/!b!');
    });

    it('folds a run holding a letter with no outline into the letters beside it, as any letters', () => {
      // `Xaλ` is two glyphs, one a letter, whatever draws them (it was ONE
      // glyph, which no neighbouring letter could be folded into). The fold
      // reads back as the same glyphs.
      expect(serialized('Xc/Xaλ')).toBe('!caλ!');
      expect(serialized('Xaλ/Xc')).toBe('!aλc!');
      expect(serialized('XM/Xhαllo')).toBe('!Mhαllo!');
      expect(roundTrip('Xc/Xaλ')).toEqual(INTACT);
      expect(roundTrip('Xaλ/Xc')).toEqual(INTACT);
    });

    it('never absorbs the old internal key into a text', () => {
      // `XTXT_λ` once surfaced as `Xλ`. It is a code name like any other now,
      // and names nothing: it is saved as written beside the letter.
      expect(serialized('Xa/XTXT_λ')).toBe('!a!/XTXT_λ');
      expect(serialized('XTXT_λ/Xa')).toBe('XTXT_λ/!a!');
    });

    // RULED 2026-09-12, and the ruling is about DIRECTION, which is why this is
    // pinned rather than left as two todos. Drawn outlines are the good outcome:
    // both letters rendered is best, one rendered and one font text is the middle,
    // both font text is the worst. A text fallback is only what the library
    // reaches for when no outline exists.
    //
    // A round trip used to move the pair the WRONG WAY, from the middle to the
    // worst: written with the internal key (`Xa/XTXT_λ`) the pair was saved as
    // `Xa/Xλ`, which read back as one text glyph "aλ". The key is an unknown
    // code now, so that road is closed, and what is pinned below is that it
    // stays closed: the save keeps the two apart and reads back unchanged.
    // Written as letters, `Xa/Xλ` is one text by design (neighbouring letters
    // are a run however they are written), and is its own fixed point.
    //
    // The trap this pin exists to catch is a "fix" that makes a round trip
    // stable by accepting a merge, since that settles it in the wrong
    // direction. The two todos below are the acceptance criteria, in order.
    it('keeps a letter beside the old internal key apart across a round trip', () => {
      expect(serialized('Xa/XTXT_λ')).toBe('!a!/XTXT_λ');
      expect(roundTrip('Xa/XTXT_λ')).toEqual(INTACT);

      // The run written as letters is one text, and its own fixed point.
      expect(serialized('Xa/Xλ')).toBe('!aλ!');
      expect(roundTrip('Xa/Xλ')).toEqual(INTACT);
    });

    it.todo('keeps an outlined letter beside a one-character text fallback across a round trip');
    it.todo('reports the merge when a round trip cannot keep the two glyphs apart');

    it('leaves a word that is already one text-fallback glyph alone', () => {
      expect(serialized('Xhαllo')).toBe('!hαllo!');
      expect(serialized('Xλόγος')).toBe('!λόγος!');
      expect(roundTrip('Xhαllo')).toEqual(INTACT);
    });
  });
});
