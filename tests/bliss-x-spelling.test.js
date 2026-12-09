import { describe, it, expect } from 'vitest';
import { textOfXCode, textSpellingOf } from '../src/lib/bliss-x-spelling.js';

/**
 * Pins `textSpellingOf`: a code string with every X run written as the inline
 * text that means the same, so that a reader of code strings never meets an X
 * code; and `textOfXCode`, the text one code held on its own names.
 *
 * Covers:
 * - `textOfXCode`: the letters of a code that is one X run, and null for
 *   every other code and for what is no string.
 * - What an X run is (`X` and letters, a hyphen allowed between two letters)
 *   and what is not one and is left as written.
 * - A bracket before a run of several letters and a mark after it: they act
 *   on the first and on the last letter of an X run, so that letter is
 *   written apart where a text would take them for all of its letters.
 * - A run with a hyphen or with a letter that has no built-in shape, which
 *   is one piece: what is written around it stays on the whole text.
 * - A run in a part of a character, written in place.
 * - Single letters written one by one, which are one text where one of them
 *   has no built-in shape and no bracket or mark parts them.
 * - Where no run is read: inside an option bracket, a caption block, an
 *   inline text and the list a `;;` opens.
 * - A run behind a `!` that closes nowhere, left as written with every run
 *   after it, since a text written there would close that mark.
 *
 * Does NOT cover:
 * - What the text spelling draws and how it is refused (a word in a part),
 *   see `BlissSVGBuilder.text-letters.test.js`.
 * - Where a text opens and closes, see `bliss-text-scanner.rules.test.js`.
 * - The readers that call this (a written string, object input, a stored
 *   definition), see the test files of those readers.
 */
describe('textSpellingOf', () => {
  describe('when a run stands alone', () => {
    it.each([
      ['XKarl', '!Karl!'],
      ['Xa', '!a!'],
      ['XAnna-Karin', '!Anna-Karin!'],
      ['Xλμ', '!λμ!'],
      ['Xλ', '!λ!'],
      ['XaXb', '!aXb!'],
      ['B313/XKarl/B291', 'B313/!Karl!/B291'],
      ['XKarl//XAnna', '!Karl!//!Anna!'],
      ['[color=red]||XKarl', '[color=red]||!Karl!'],
      ['[color=red]|XKarl', '[color=red]|!Karl!'],
      ['Xa5|XKarl', 'Xa5|!Karl!'],
      ['[color=red]Xa/XKarl', '[color=red]!a!/!Karl!'],
    ])('writes %s as %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });
  });

  describe('when a bracket stands before a run', () => {
    // note: a bracket before an X run is the first letter's only, where the same
    // bracket before a text is every letter's
    it.each([
      ['[color=red]XKarl', '[color=red]!K!/!arl!'],
      ['[color=red]>XKarl', '[color=red]>!K!/!arl!'],
      ['>XKarl', '>!K!/!arl!'],
      ['[color=red][x=2]XKarl', '[color=red][x=2]!K!/!arl!'],
      ['[color=red]XKa', '[color=red]!K!/!a!'],
    ])('writes the first letter of %s apart: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });

    it.each([
      ['[color=red]Xa', '[color=red]!a!'],
      ['[color=red]XAnna-Karin', '[color=red]!Anna-Karin!'],
      ['[color=red]Xλμ', '[color=red]!λμ!'],
    ])('keeps the bracket of %s on the whole of what it was on: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });
  });

  describe('when a mark follows a run', () => {
    // note: a position after an X run moves its last letter only, where the
    // same position after a text moves the block
    it.each([
      ['XKarl:2,3', '!Kar!/!l!:2,3'],
      ['XKa:2,3', '!K!/!a!:2,3'],
      ['XKarl;', '!Kar!/!l!;'],
      ['XKarl;/B313', '!Kar!/!l!;/B313'],
      ['XKarl^:2,3', '!Kar!/!l!^:2,3'],
      ['XKarl:2,3{hi}', '!Kar!/!l!:2,3{hi}'],
      ['XKarl:2,3;B81', '!Kar!/!l!:2,3;B81'],
    ])('writes the last letter of %s apart: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });

    it.each([
      ['XKarl^', '!Karl!^'],
      ['XKarl;;B81', '!Karl!;;B81'],
      ['XKarl^;;B81', '!Karl!^;;B81'],
      ['XKarl{hi}', '!Karl!{hi}'],
      ['XKarl^/B313', '!Karl!^/B313'],
    ])('keeps %s one text, which takes the mark as its last letter does: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });

    it('writes both the first and the last letter apart where a bracket stands before and a position after', () => {
      expect(textSpellingOf('[color=red]XKarl:2,3')).toBe('[color=red]!K!/!ar!/!l!:2,3');
      expect(textSpellingOf('[color=red]XKa:2,3')).toBe('[color=red]!K!/!a!:2,3');
    });

    it.each([
      ['Xa:2,3', '!a!:2,3'],
      ['XAnna-Karin:2,3', '!Anna-Karin!:2,3'],
      ['Xλμ:2,3', '!λμ!:2,3'],
      ['[color=red]Xλμ^:2,3', '[color=red]!λμ!^:2,3'],
    ])('keeps the mark of %s on the whole of what it was on: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });
  });

  describe('when a part follows a run', () => {
    // note: ';' composes a part onto one character, and a run of several letters
    // is a word, so the run stays whole and is refused as the word it is
    it.each([
      ['XKarl;B81', '!Karl!;B81'],
      ['[color=red]XKarl;B81', '[color=red]!Karl!;B81'],
      ['XKarl;B81:2,3', '!Karl!;B81:2,3'],
      ['XKarl;[color=red]>B81', '!Karl!;[color=red]>B81'],
      ['XKarl;[color=red]', '!Karl!;[color=red]'],
      ['XKarl;!a!', '!Karl!;!a!'],
      ['XKarl;Xa', '!Karl!;!a!'],
    ])('keeps %s one text: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });

    it('writes one letter with its part in place', () => {
      expect(textSpellingOf('Xa;B81')).toBe('!a!;B81');
    });
  });

  describe('when a run stands in a part', () => {
    it.each([
      ['H;Xa', 'H;!a!'],
      ['Xa;Xb:3,0', '!a!;!b!:3,0'],
      ['B313;Xa:3,0', 'B313;!a!:3,0'],
      ['H;[color=red]>Xa', 'H;[color=red]>!a!'],
      ['H;Xλ', 'H;!λ!'],
      ['H;Xab', 'H;!ab!'],
      ['H;Xab:2,3', 'H;!ab!:2,3'],
      ['H;XAnna-Karin', 'H;!Anna-Karin!'],
      ['B313;XAnna-Karin:3,0', 'B313;!Anna-Karin!:3,0'],
      ['H;Xa/XKarl:2,3', 'H;!a!/!Kar!/!l!:2,3'],
    ])('writes %s in place: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });
  });

  describe('when single letters are written one by one', () => {
    it.each([
      ['XK/Xa/Xr/Xl', '!K!/!a!/!r!/!l!'],
      ['XK/[color=red]Xa/Xrl', '!K!/[color=red]!a!/!rl!'],
      ['XA/RK:-1/XV', '!A!/RK:-1/!V!'],
      ['Xa/Xb:2,3', '!a!/!b!:2,3'],
    ])('writes each letter of %s where it stands: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });

    // note: a row of X letters with one that has no built-in shape is one piece
    // in the released library, however it was written
    it.each([
      ['Xa/Xλ', '!aλ!'],
      ['Xa/Xb/Xλ', '!abλ!'],
      ['Xλ/Xa', '!λa!'],
      ['XKarl/Xλ', '!Karlλ!'],
      ['Xλ/XKarl:2,3', '!λKarl!:2,3'],
      ['Xa/Xλ:2,3', '!aλ!:2,3'],
      ['Xa/Xλ^', '!aλ!^'],
      ['Xa/Xλ{hi}', '!aλ!{hi}'],
      ['Xa / Xλ', '!aλ!'],
      ['B313/Xa/Xλ/B291', 'B313/!aλ!/B291'],
    ])('writes %s as one text, since a letter of it has no built-in shape: %s', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });

    it.each([
      ['a bracket', 'XK/[color=red]Xλ', '!K!/[color=red]!λ!'],
      ['a bracket before a run', '[color=red]XKa/Xλ', '[color=red]!K!/!aλ!'],
      ['a bracket on the letter before', '[color=red]Xλ/Xa', '[color=red]!λ!/!a!'],
      ['a mark', 'Xa:2,3/Xλ', '!a!:2,3/!λ!'],
      ['a caption block', 'Xa{hi}/Xλ', '!a!{hi}/!λ!'],
      ['a part', 'Xa;B81/Xλ', '!a!;B81/!λ!'],
      ['a word break', 'Xa//Xλ', '!a!//!λ!'],
      ['another code', 'Xa/RK:-1/Xλ', '!a!/RK:-1/!λ!'],
      ['a run with a hyphen', 'Xa/Xb-c/Xλ', '!a!/!b-c!/!λ!'],
      ['a run of its own with no built-in shape', 'Xλμ/Xa', '!λμ!/!a!'],
    ])('keeps the letters apart where %s parts them: %s', (_, written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });
  });

  describe('when what is written is no X run', () => {
    it.each([
      'Xa5', 'X-', 'Xa-', 'X-a', 'Xa--b', "Xdon't", 'XTXT_hi', 'MAXWELL', 'X', 'B313', '', 'Xa.b', 'XKarl[color=red]',
      'B313X', 'Xa|B313', 'XKarl[color=red]!/B313',
    ])('returns %j as written', (written) => {
      expect(textSpellingOf(written)).toBe(written);
    });
  });

  describe('when an X stands where no code is read', () => {
    it.each([
      ['a caption block', 'B313{Xavier}'],
      ['an option value', '[title=XKarl]||B313'],
      ['an inline text', '!XKarl!/B313'],
      ['an inline text that holds the mark that parts characters', '!a/Xb/Xc/d!'],
      ['the list a ;; opens', 'B313;;Xa'],
    ])('returns %s as written', (_, written) => {
      expect(textSpellingOf(written)).toBe(written);
    });

    it('writes the run beside it', () => {
      expect(textSpellingOf('[title=XKarl]||XAnna{Xavier}/B313;;Xa')).toBe('[title=XKarl]||!Anna!{Xavier}/B313;;Xa');
    });
  });

  describe('when a ! that closes nowhere stands before a run', () => {
    it.each([
      '!x/XKarl', '!foo/B313/XKarl/Xa', '!Karl/XKarl/Xa', '!foo/Xa/Xa', 'B313;!foo/XKarl/Xa', 'B313/!foo/Xa//Xb/Xc',
      '!foo/[color=red]Xa/Xb{hi}/Xc',
    ])('returns %j as written', (written) => {
      expect(textSpellingOf(written)).toBe(written);
    });

    it.each([
      ['XKarl/!foo/Xa/Xb', '!Karl!/!foo/Xa/Xb'],
      ['Xa//Xb/!foo/Xc/Xd/Xe', '!a!//!b!/!foo/Xc/Xd/Xe'],
    ])('writes only the runs before the mark: %j as %j', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });

    it('writes the runs after a text that closes the mark', () => {
      expect(textSpellingOf('!foo/Xa/!b!/Xc')).toBe('!foo/Xa/!b!/!c!');
    });
  });

  describe('when whitespace is written in or around a run', () => {
    it.each([
      ['X Karl', '!Karl!'],
      ['XKa rl', '!Karl!'],
      ['XK / Xa', '!K!/ !a!'],
      [' XKarl ', ' !Karl!'],
      ['[color=red] XKarl : 2,3', '[color=red] !K!/!ar!/!l!: 2,3'],
      ['XKarl ; B81', '!Karl!; B81'],
      ['XKarl ; ; B81', '!Karl!; ; B81'],
      // pins that whitespace before the list a ;; opens parts no letter: the run stays one text
      ['XKarl^ ;;B81', '!Karl!^ ;;B81'],
    ])('reads %j as the run without it: %j', (written, spelling) => {
      expect(textSpellingOf(written)).toBe(spelling);
    });
  });

  describe('when the text spelling is read again', () => {
    it.each([
      'XKarl', '[color=red]XKarl:2,3', 'Xa/Xb/Xλ', 'H;Xa', 'XKarl;B81', 'XAnna-Karin', 'Xa;Xb:3,0', '[title=XKarl]||XAnna{Xavier}',
    ])('finds no run left in what it wrote for %s', (written) => {
      const spelling = textSpellingOf(written);

      expect(textSpellingOf(spelling)).toBe(spelling);
    });
  });
});

describe('textOfXCode', () => {
  describe('when the code is one X run', () => {
    it.each([
      ['Xa', 'a'],
      ['Xab', 'ab'],
      ['XKarl', 'Karl'],
      ['XAnna-Karin', 'Anna-Karin'],
      ['Xλ', 'λ'],
      ['Xhαllo', 'hαllo'],
      ['XX', 'X'],
    ])('names the text of %s as %s', (code, text) => {
      expect(textOfXCode(code)).toBe(text);
    });
  });

  describe('when the code is anything else', () => {
    it.each([
      ['X'],
      ['Xa5'],
      ['X-'],
      ['Xa-'],
      ['X-a'],
      ['Xa--b'],
      ["Xdon't"],
      ['XTXT_ab'],
      ['xab'],
      ['aXb'],
      ['MAXWELL'],
      ['B313'],
      ['Xa/Xb'],
      ['Xa;Xb'],
      ['Xa b'],
      [' Xa'],
      ['[color=red]Xa'],
      ['Xa^'],
      ['Xa:2,3'],
      ['!a!'],
      [''],
    ])('names no text for %s', (code) => {
      expect(textOfXCode(code)).toBeNull();
    });

    it.each([
      [undefined],
      [null],
      [42],
      [['X', 'a']],
      [{ codeName: 'Xa' }],
    ])('names no text for %s, which is no string', (code) => {
      expect(textOfXCode(code)).toBeNull();
    });
  });
});
