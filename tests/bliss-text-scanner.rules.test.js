import { describe, it, expect } from 'vitest';
import {
  scanRegions, fitsShortForm, closesWithCaption, withoutReservedMarks, judgedCodeString, characterCountOfText, textsOf, TEXT_STAND_IN,
} from '../src/lib/bliss-text-scanner.js';
import { blissElementDefinitions } from '../src/lib/bliss-element-definitions.js';
import { customTests, shapeTests, curatedTests } from './BlissSVGBuilder.visual-regression.e2e.cases.js';
import { optionBracketsOf, isComparable } from './utils/option-bracket-oracle.js';

/**
 * Pins where the region scanner finds an inline text (`!...!`), a caption
 * block (`{...}`) and an option bracket in a raw code string, and the one
 * test the reader and the writer share for the short spellings.
 *
 * Covers:
 * - Where `!` opens a text: where a character may start, after any option
 *   brackets written there, and where a part may start: after a single `;`
 *   and after the `>` that scopes an option to a part. Never in the list a
 *   `;;` opens.
 * - Where a text closes: the first `!` followed by `/`, `;`, `^`, `:`, `{` or
 *   the end of the input, whitespace skipped; empty and unclosed texts.
 * - Where a caption opens and closes: the first `}` followed by `/`, `{` or
 *   the end of the input.
 * - That nothing opens inside a region.
 * - Region positions and verbatim content, whitespace and line breaks kept.
 * - `fitsShortForm` for both kinds.
 * - `closesWithCaption`: whether a block written after a given text reads back
 *   as its caption.
 * - Option brackets equal to the brackets the parser's rule written out by hand
 *   finds, on every input of the picture suite.
 * - The two reserved characters replaced before anything is read.
 * - `judgedCodeString`: a code string without the content that is not code.
 * - `characterCountOfText`: how many characters a text is read as.
 * - `textsOf`: the texts a code string writes, as written and what they hold.
 *
 * Does NOT cover:
 * - The same bracket comparison and the `fitsShortForm` laws over generated
 *   strings, see `bliss-text-scanner.property.test.js`.
 * - What the parser makes of a region, see `BlissParser.inline-text.test.js`
 *   and `BlissParser.captions.test.js`.
 */

const textAndCaptions = (input) => scanRegions(input)
  .filter((region) => region.kind !== 'options')
  .map((region) => [region.kind, region.content]);

describe('bliss-text-scanner rules', () => {
  describe('when a "!" stands where a character may start', () => {
    it.each([
      ['!Karl!', 'Karl'],
      ['B513/!Karl!', 'Karl'],
      ['B313//!New York!//B291', 'New York'],
      ['[color=red]!Karl!', 'Karl'],
      ['[color=red]|!Karl!', 'Karl'],
      ['[grid]||!Karl!', 'Karl'],
      ['[a=1]||[b=2]|[c=3]!Karl!', 'Karl'],
      ['[a=1][b=2]!Karl!', 'Karl'],
      ['B313/ !Karl!', 'Karl'],
      ['[a=1] !Karl!', 'Karl'],
      ['B313:2,3/!a!', 'a'],
    ])('opens a text in %j', (input, content) => {
      expect(textAndCaptions(input)).toEqual([['text', content]]);
    });
  });

  describe('when a "!" stands anywhere else', () => {
    it.each([
      ['B291;;!B86'],
      ['B291;B81;B97/C8;;!B86'],
      ['B313^!x!'],
      ['B313!'],
      ['B313!x!'],
      ['XHi!'],
      // note: the bracket does not stand where a character may start
      ['B313[c=1]!Karl!'],
      ['/[!a!'],
    ])('leaves %j without a text', (input) => {
      expect(textAndCaptions(input)).toEqual([]);
    });
  });

  describe('when a "!" stands where a part may start', () => {
    it.each([
      ['H;!a!', ['a']],
      ['B291;!Karl!', ['Karl']],
      ['B313;!a!:3,0', ['a']],
      ['!a!;!b!:3,0', ['a', 'b']],
      ['H;!a!;!b!', ['a', 'b']],
      ['H; !a!', ['a']],
      [';!a!', ['a']],
      ['[c=1]>!a!', ['a']],
      ['[c=1]>!Karl!', ['Karl']],
      ['[c=1] > !a!', ['a']],
      ['>!a!', ['a']],
      ['[a=1][c=1]>!a!', ['a']],
      ['[a=1]>[c=1]>!a!', ['a']],
      ['>[c=1]>!a!', ['a']],
      ['H;[c=1]>!a!', ['a']],
      ['H;>!a!', ['a']],
      ['H;[c=1]!a!', ['a']],
      ['B313/H;!a!', ['a']],
      // note: a bracket or a code between two ';' keeps them apart, so neither pair opens a list
      ['H;[c=1];!a!', ['a']],
      ['H;B81;!a!', ['a']],
    ])('opens a text in %j', (input, contents) => {
      expect(textAndCaptions(input)).toEqual(contents.map((content) => ['text', content]));
    });

    it.each([
      // note: one ">" scopes one bracket, and a bare one stands only first
      ['>>!a!'],
      ['[c=1]>>!a!'],
      ['H>!a!'],
      ['H;B81>!a!'],
    ])('leaves %j without a text', (input) => {
      expect(textAndCaptions(input)).toEqual([]);
    });
  });

  describe('when a "!" stands in the list a ";;" opens', () => {
    it.each([
      ['B291;;!B81'],
      ['B291; ;!B81'],
      ['B291;\t;!B81'],
      ['B291;\n;!B81'],
      ['B291;;;!B81'],
      ['B291;;!B81;!B86'],
      // note: the list runs to the end of its character, so a single ";" in it opens nothing
      ['B291;;B81;!a!'],
      ['B291;;B81;[c=1]>!a!'],
      ['H;!a'],
    ])('leaves %j without a text', (input) => {
      expect(textAndCaptions(input)).toEqual([]);
    });

    it('reads a text again in the character after the list', () => {
      expect(textAndCaptions('B291;;!B81/!hi!')).toEqual([['text', 'hi']]);
      expect(textAndCaptions('B291;;B81/H;!a!')).toEqual([['text', 'a']]);
    });

    it('reads the text before a list, and none in it', () => {
      expect(textAndCaptions('!a!;;!B81')).toEqual([['text', 'a']]);
      expect(textAndCaptions('H;!a!;;!B81')).toEqual([['text', 'a']]);
    });
  });

  describe('when a text is closed', () => {
    it.each([
      ['!Hi!!', [['text', 'Hi!']]],
      ['!a!b!', [['text', 'a!b']]],
      ['!a!/b!', [['text', 'a']]],
      ['!Hi! /B313', [['text', 'Hi']]],
      ['!Hi! there!', [['text', 'Hi! there']]],
      ['!a!;B81', [['text', 'a']]],
      ['!a!^', [['text', 'a']]],
      ['!a!:2,0', [['text', 'a']]],
      ['!a!{b}', [['text', 'a'], ['caption', 'b']]],
      ['!a!|b!', [['text', 'a!|b']]],
      ['!a![b]!', [['text', 'a![b]']]],
      ['!a{b}!', [['text', 'a{b}']]],
      ['!a/b!', [['text', 'a/b']]],
      ['!a//b!', [['text', 'a//b']]],
      ['!a;b!', [['text', 'a;b']]],
      ['! !', [['text', ' ']]],
      ['!!!', [['text', '!']]],
      ['!!x!', [['text', '!x']]],
      // note: no escaping, so a forgotten closing mark reaches the next one
      ['!Karl//B464/!x!', [['text', 'Karl//B464/!x']]],
      ['!a!!/B313', [['text', 'a!']]],
      ['!a! !', [['text', 'a! ']]],
      ['! a !', [['text', ' a ']]],
      ['!a\nb!', [['text', 'a\nb']]],
      ['!a!\n;B81', [['text', 'a']]],
    ])('reads %j as %j', (input, regions) => {
      expect(textAndCaptions(input)).toEqual(regions);
    });
  });

  describe('when a text is empty or never closed', () => {
    it.each([
      ['!!'],
      ['!!/B313'],
      ['!Karl'],
      ['!Karl//B464'],
      ['!a!b'],
    ])('leaves %j without a text', (input) => {
      expect(textAndCaptions(input)).toEqual([]);
    });

    it('goes on reading after the opening mark that was no text', () => {
      expect(textAndCaptions('!!/!a!')).toEqual([['text', 'a']]);
      expect(textAndCaptions('!Karl/B313{hi}')).toEqual([['caption', 'hi']]);
    });
  });

  describe('when a caption block is written', () => {
    it.each([
      ['B464{name}', ['name']],
      ['B313{and/or}', ['and/or']],
      ['B313{a {b} c}', ['a {b} c']],
      ['B313{a}|b}', ['a}|b']],
      ['B313{a}/B291', ['a']],
      ['B313{a}{b}', ['a', 'b']],
      ['B313{a} {b}', ['a', 'b']],
      ['B313{a}//B291{b}', ['a', 'b']],
      ['B313{}', ['']],
      ['B313{ }', [' ']],
      ['{hi}', ['hi']],
      ['{hi}/B313', ['hi']],
      ['B313//{hi}', ['hi']],
      ['B313{a}}', ['a}']],
      ['B313{{a}', ['{a']],
      ['B313{!a!}', ['!a!']],
      ['B313 {hi}', ['hi']],
      ['B313/B291;;B86{hi}', ['hi']],
      ['B313{x[y]z}', ['x[y]z']],
      ['B313{a\nb}', ['a\nb']],
      ['B313{a}\n/B291', ['a']],
    ])('reads the captions of %j as %j', (input, contents) => {
      expect(textAndCaptions(input)).toEqual(contents.map((content) => ['caption', content]));
    });
  });

  describe('when a "{" is never closed by a "}" that may end a caption', () => {
    it.each([
      ['B313{hi'],
      ['B313{a};B81'],
      ['B313{a}:2,3'],
      ['B313{a}^'],
      ['{hi}B313'],
    ])('leaves %j without a caption', (input) => {
      expect(textAndCaptions(input)).toEqual([]);
    });
  });

  describe('when a mark stands inside an option bracket', () => {
    it.each([
      ['[caption="a}/b"]|B313', 'caption="a}/b"'],
      ['[x="!a!"]||B313', 'x="!a!"'],
      ['[caption={x}]|B313', 'caption={x}'],
    ])('reads %j as one bracket and nothing else', (input, content) => {
      expect(scanRegions(input).map((region) => [region.kind, region.content])).toEqual([['options', content]]);
    });

    it('reads a bracket that follows an unclosed "{" or "!"', () => {
      expect(scanRegions('B313{[a=1]').map((region) => region.kind)).toEqual(['options']);
      expect(scanRegions('!x[a=1]').map((region) => region.kind)).toEqual(['options']);
    });
  });

  describe('when regions are located', () => {
    it('gives each region the index of its opening mark and the index after its closing mark', () => {
      expect(scanRegions('[a=1]|B513/!Karl!{my name}')).toEqual([
        { kind: 'options', start: 0, end: 5, content: 'a=1' },
        { kind: 'text', start: 11, end: 17, content: 'Karl' },
        { kind: 'caption', start: 17, end: 26, content: 'my name' },
      ]);
    });

    it('returns no region for a string without marks, and for the empty string', () => {
      expect(scanRegions('B313/B291;B81')).toEqual([]);
      expect(scanRegions('')).toEqual([]);
    });

    it('leaves an unclosed bracket as ordinary characters', () => {
      expect(scanRegions('[a=1/B313')).toEqual([]);
      // note: quote marks are not read, so the `]` between them ends the bracket
      expect(scanRegions('[a="]";b/B313').map((region) => region.content)).toEqual(['a="']);
      // a `[` that nothing closes opens nothing; the pair behind it is a bracket
      expect(scanRegions('[a=[b]/B313').map((region) => [region.start, region.content])).toEqual([[3, 'b']]);
    });
  });

  describe('when the input holds a reserved character', () => {
    it('replaces U+FDD0 and U+FDD1 by U+FFFD, inside regions and outside them', () => {
      expect(withoutReservedMarks('a\uFDD0b\uFDD1c')).toBe('a\uFFFDb\uFFFDc');
      expect(textAndCaptions('!a\uFDD0!{b\uFDD1}')).toEqual([['text', 'a\uFFFD'], ['caption', 'b\uFFFD']]);
      expect(scanRegions('[k=\uFDD0]B313')[0].content).toBe('k=\uFFFD');
    });

    it('leaves every other character as written', () => {
      expect(withoutReservedMarks('a\uFDCFb\uFDD2c\uFFFDd')).toBe('a\uFDCFb\uFDD2c\uFFFDd');
    });
  });

  describe('when fitsShortForm is asked about a caption', () => {
    it.each([
      ['name', true],
      ['', true],
      ['a}', true],
      ['a}b', true],
      ['a}|b', true],
      ['and/or', true],
      [' hi ', true],
      ['a}/b', false],
      ['a} /b', false],
      ['a}{b', false],
      ['a} {b', false],
      ['a\uFDD0', false],
    ])('answers for %j: %s', (content, fits) => {
      expect(fitsShortForm('caption', content)).toBe(fits);
    });
  });

  describe('when closesWithCaption is asked about a block after a written word', () => {
    it.each([
      ['B313', 'name', true],
      ['', 'hi', true],
      ['[color=red]|', 'hi', true],
      ['B313;;B86', 'a; b', true],
      ['!Karl!', 'hi', true],
      ['B313', '', true],
      ['B313', 'a}/b', false],
      ['B313', 'a}{b', false],
      ['B313', 'a﷐', false],
      // an unclosed "!" where a character starts closes on the "!:" of the caption
      ['!abc', 'wait!: now', false],
      ['!abc', 'wait! now', true],
      // an unclosed "{" before the block takes the block's own "}" for its end
      ['B313{a', 'b', false],
    ])('answers for %j followed by the caption %j: %s', (before, caption, closes) => {
      expect(closesWithCaption(before, caption)).toBe(closes);
    });

  });

  describe('when fitsShortForm is asked about a text', () => {
    it.each([
      ['Karl', true],
      [' ', true],
      ['Hi!', true],
      ['!', true],
      ['a}/b', true],
      ['', false],
      ['Hi!/Go', false],
      ['a!;b', false],
      ['a!^', false],
      ['a!:b', false],
      ['a!{b', false],
      ['a! /b', false],
      ['!/[a]', false],
      ['a\uFDD1', false],
    ])('answers for %j: %s', (content, fits) => {
      expect(fitsShortForm('text', content)).toBe(fits);
    });
  });

  describe('when the option brackets of the picture suite are compared with the rule written out by hand', () => {
    const suiteInputs = [
      ...Object.keys(blissElementDefinitions),
      ...shapeTests.map((test) => test.code),
      ...customTests.map((test) => test.code),
      ...curatedTests.map((test) => test.code),
    ].filter(isComparable);

    const scannedBrackets = (input) => scanRegions(input)
      .map((region) => [region.kind, region.start, region.end, region.content]);

    it('finds the same brackets, no more and no fewer, on every input', () => {
      const bracketed = suiteInputs.filter((input) => optionBracketsOf(input).length > 0);
      expect(suiteInputs.length).toBeGreaterThan(2000);
      expect(bracketed.length).toBeGreaterThanOrEqual(60);
      for (const input of suiteInputs) {
        expect(scannedBrackets(input), input)
          .toEqual(optionBracketsOf(input).map((bracket) => ['options', ...bracket]));
      }
    });

    it.each([
      ['[a="]"]B313', [[0, 5, 'a="']]],
      ["[a=']';b=2]|B313", [[0, 5, "a='"]]],
      ['[a=1][b=2]B313', [[0, 5, 'a=1'], [5, 10, 'b=2']]],
      ['[a=[b]]B313', [[0, 7, 'a=[b]']]],
      ['[a=[b[c]];d=[e]]B313', [[0, 16, 'a=[b[c]];d=[e]']]],
      ['[a=[b]B313/[c=1]B291', [[3, 6, 'b'], [11, 16, 'c=1']]],
      ['B313;[c=1]>B81/[]B291', [[5, 10, 'c=1'], [15, 17, '']]],
      ['[a="\\"]"]B313', [[0, 7, 'a="\\"']]],
      ["[a=it's]B313/[b=don't]B291", [[0, 8, "a=it's"], [13, 22, "b=don't"]]],
      ["[']']B313", [[0, 3, "'"]]],
      ['[a= "]";b]B313', [[0, 6, 'a= "']]],
      ['[a="x" "]"]B313', [[0, 9, 'a="x" "']]],
      ['[a="]"/B313', [[0, 5, 'a="']]],
      ["[a='tis]B313/[b=don't]B291", [[0, 8, "a='tis"], [13, 22, "b=don't"]]],
      ['[a="]" ]B313', [[0, 5, 'a="']]],
    ])('agrees with the rule written out by hand on %j', (input, brackets) => {
      expect(optionBracketsOf(input)).toEqual(brackets);
      expect(scannedBrackets(input)).toEqual(brackets.map((bracket) => ['options', ...bracket]));
    });
  });

  describe('when a code string is read for its code only', () => {
    it('removes a caption block and keeps the code around it', () => {
      expect(judgedCodeString('B313{a/b}/B291{c;;d}')).toBe('B313/B291');
    });

    // note: a text is content in every code string, and a text of built-in letters is
    // one character for each letter, so its stand-ins are parted as characters are
    it('leaves a stand-in for each letter of a text, parted by the / that parts characters', () => {
      expect(judgedCodeString('B513/!a/b!{c}')).toBe('B513/' + [TEXT_STAND_IN, TEXT_STAND_IN, TEXT_STAND_IN].join('/'));
    });

    it('keeps what is written on a text after the stand-in of its last letter', () => {
      expect(judgedCodeString('B513/!a/b!:2,0{c}'))
        .toBe('B513/' + [TEXT_STAND_IN, TEXT_STAND_IN, TEXT_STAND_IN].join('/') + ':2,0');
    });

    it('empties an option bracket, whatever it holds, and leaves it where it stands', () => {
      expect(judgedCodeString('[x={a}]B313/!b!')).toBe('[]B313/' + TEXT_STAND_IN);
      expect(judgedCodeString('[href=https://e.com/a;title=a:5^]>B313;[data-x=a[1;2]b]B81')).toBe('[]>B313;[]B81');
    });

    it('keeps a bracket that nothing closes as written: it is no option bracket', () => {
      expect(judgedCodeString('[title=a/b>B313')).toBe('[title=a/b>B313');
    });

    it('replaces a reserved character before it reads, so none passes for a text', () => {
      expect(judgedCodeString(TEXT_STAND_IN + '/!a!')).toBe('\uFFFD/' + TEXT_STAND_IN);
    });

    // regression: a typed stand-in passed for a text where the code string writes
    // neither mark, and a reader asking for that text's letters threw
    it('replaces a reserved character where the code string writes neither mark', () => {
      const replaced = String.fromCharCode(0xFFFD);

      expect(judgedCodeString(TEXT_STAND_IN)).toBe(replaced);
      expect(judgedCodeString('B313/' + TEXT_STAND_IN)).toBe('B313/' + replaced);
    });

    // pins the test for "neither mark"; killed its negated pattern, a survivor of
    // the 2026-12 stryker run
    it('reads a text whose only letter is a mark it looks for', () => {
      expect(judgedCodeString('!{!')).toBe(TEXT_STAND_IN);
    });

    it('returns a code string that writes no bracket, text or block as written', () => {
      expect(judgedCodeString('B313/B291;B81:2,0^')).toBe('B313/B291;B81:2,0^');
    });

    it('leaves one stand-in a letter for a text a font draws, as for any text', () => {
      expect(judgedCodeString('B513/!λμ!')).toBe('B513/' + [TEXT_STAND_IN, TEXT_STAND_IN].join('/'));
    });
  });

  describe('when a text is counted as characters', () => {
    it.each([
      ['Karl', 4],
      ['a', 1],
      ['a b', 3],
      ['a/b', 3],
      // e with a combining accent is one letter
      ['éa', 2],
      // a letter with no built-in shape counts as any letter does
      ['λμ', 2],
      ['Kλ', 2],
      ['aλb', 3],
    ])('counts %j as one character for each letter, whatever draws it: %i', (text, count) => {
      expect(characterCountOfText(text)).toBe(count);
    });

    it('counts a text that holds nothing as one character: it is written where one stands', () => {
      expect(characterCountOfText('')).toBe(1);
    });
  });

  describe('when the texts of a code string are listed', () => {
    it('lists each text as written between its marks and what it holds, in order, and no caption', () => {
      expect(textsOf('B513/!a/b!:2,0/!c!{x}')).toEqual([
        { written: '!a/b!', content: 'a/b' },
        { written: '!c!', content: 'c' },
      ]);
    });

    it.each([
      ['no mark', 'B313/B291'],
      ['a mark inside a caption block only', 'B313{a/!b!}'],
      ['a mark that opens no text', 'B291!a!'],
    ])('lists nothing for a code string with %s', (_, codeString) => {
      expect(textsOf(codeString)).toEqual([]);
    });

    it('reads past a reserved character as the other readers do', () => {
      expect(textsOf(TEXT_STAND_IN + '/!a!')).toEqual([{ written: '!a!', content: 'a' }]);
    });
  });
});
