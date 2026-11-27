/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { OPTION_BRACKET_CONTENT } from "./bliss-constants.js";

// One option bracket starting exactly where the scan stands, read by the
// grammar every other reader of a bracket uses, so they agree on where it ends.
const OPTION_BRACKET_AT = new RegExp(String.raw`\[(` + OPTION_BRACKET_CONTENT + String.raw`)\]`, 'y');

// The end of the input, as the thing that follows a closing mark there.
const END_OF_INPUT = '';
// What may follow the mark that closes a region, whitespace skipped. A mark
// followed by anything else is content: there is no escaping.
const TEXT_FOLLOWERS = new Set(['/', ';', '^', ':', '{', END_OF_INPUT]);
const CAPTION_FOLLOWERS = new Set(['/', '{', END_OF_INPUT]);

const RESERVED_MARKS = /[\uFDD0\uFDD1]/g;

/**
 * A code string with the two characters the parser keeps for its own marks
 * (the noncharacters U+FDD0 and U+FDD1) replaced by U+FFFD, so neither can be
 * typed. One character for one, so no index moves.
 *
 * @param {string} codeString
 * @returns {string}
 */
export const withoutReservedMarks = (codeString) => codeString.replace(RESERVED_MARKS, '\uFFFD');

// For every index, the index of the first mark at or after it that closes a
// text, and the same for a caption; -1 where none follows. Whether a mark
// closes depends only on what follows it, never on where its region opened,
// so one pass from the end answers for every opening mark.
const closingMarksOf = (text) => {
  const textClose = new Array(text.length + 1).fill(-1);
  const captionClose = new Array(text.length + 1).fill(-1);
  let follower = END_OF_INPUT;
  for (let i = text.length - 1; i >= 0; i--) {
    const character = text[i];
    textClose[i] = character === '!' && TEXT_FOLLOWERS.has(follower) ? i : textClose[i + 1];
    captionClose[i] = character === '}' && CAPTION_FOLLOWERS.has(follower) ? i : captionClose[i + 1];
    if (!/\s/.test(character)) follower = character;
  }
  return { textClose, captionClose };
};

/**
 * The protected regions of a raw code string, in input order: the stretches
 * whose content is not code.
 *
 * - `options`: an option bracket, `[...]`.
 * - `text`: an inline text, `!...!`. It opens only where a character may
 *   start: at the start of the input or after `/` or `|`, with any whole option
 *   brackets written there stepped over. It closes at the first `!` followed by
 *   `/`, `;`, `^`, `:`, `{` or the end of the input. An empty or unclosed one is
 *   no text, and its opening mark an ordinary character.
 * - `caption`: a caption block, `{...}`. It opens anywhere outside a bracket
 *   and a text, and closes at the first `}` followed by `/`, `{` or the end of
 *   the input. An unclosed one is no caption.
 *
 * Whitespace is skipped when looking at what follows a closing mark, and is
 * kept inside a text and a caption. Nothing opens inside a region.
 *
 * `start` is the index of the opening mark, `end` the index after the closing
 * mark, `content` what stands between them, with the reserved characters
 * replaced (see withoutReservedMarks).
 *
 * @param {string} codeString
 * @returns {Array<{kind: 'options'|'text'|'caption', start: number, end: number, content: string}>}
 */
export function scanRegions(codeString) {
  const text = withoutReservedMarks(codeString);
  const { textClose, captionClose } = closingMarksOf(text);
  const regions = [];
  const addRegion = (kind, start, close) => {
    regions.push({ kind, start, end: close + 1, content: text.slice(start + 1, close) });
    return close + 1;
  };
  let characterMayStart = true;
  let i = 0;
  while (i < text.length) {
    const character = text[i];
    if (character === '[') {
      OPTION_BRACKET_AT.lastIndex = i;
      const bracket = OPTION_BRACKET_AT.exec(text);
      if (bracket) {
        // A bracket is stepped over: a character may start after it exactly
        // where one could have started before it.
        i = addRegion('options', i, i + bracket[0].length - 1);
        continue;
      }
    } else if (character === '!' && characterMayStart && textClose[i + 1] > i + 1) {
      i = addRegion('text', i, textClose[i + 1]);
      characterMayStart = false;
      continue;
    } else if (character === '{' && captionClose[i + 1] !== -1) {
      i = addRegion('caption', i, captionClose[i + 1]);
      characterMayStart = false;
      continue;
    }
    if (character === '/' || character === '|') characterMayStart = true;
    else if (!/\s/.test(character)) characterMayStart = false;
    i++;
  }
  return regions;
}

/**
 * Whether `content` written between the marks of `kind` is read back as
 * exactly `content`: the one test the reader and the writer share, asked of
 * the scanner itself rather than restated as a second rule.
 *
 * The first region decides. The opening mark of the written form stands where
 * its kind may open, so a region opens there unless a text would be empty, and
 * any region that opens later is shorter than `content`. Its content is then
 * `content` exactly when its closing mark is the last character written.
 *
 * @param {'text'|'caption'} kind
 * @param {string} content
 * @returns {boolean}
 */
export function fitsShortForm(kind, content) {
  const written = kind === 'caption' ? `B313{${content}}` : `!${content}!`;
  return scanRegions(written)[0]?.content === content;
}

/**
 * Whether `caption` written as a block right after `before` is read back as
 * that caption: the last region found closes on the last character written,
 * the block's own closing mark, and holds exactly that text. What stands
 * before the block decides with it, since a region left open there (an
 * unclosed inline text or block) can close inside the block and take it in.
 * A region is always found, the written block or one that holds its opening
 * mark.
 *
 * @param {string} before
 * @param {string} caption
 * @returns {boolean}
 */
export function closesWithCaption(before, caption) {
  const written = `${before}{${caption}}`;
  const last = scanRegions(written).at(-1);
  return last.end === written.length && last.content === caption;
}

// A code string rewritten around its protected regions (the option brackets,
// inline texts and caption blocks the scanner finds): each region becomes what
// `ofRegion` makes of it, and each stretch of code between them what `ofCode`
// makes of it. Every reader that has to tell code from content reads through
// this, so they agree with the parser on where a region stands.
export const aroundRegions = (codeString, ofRegion, ofCode) => {
  let read = '';
  let at = 0;
  for (const region of scanRegions(codeString)) {
    read += ofCode(codeString.slice(at, region.start)) + ofRegion(region);
    at = region.end;
  }
  return read + ofCode(codeString.slice(at));
};

// What stands in for an inline text where a code string is read for its code
// only. No code string holds this character once the kept ones are replaced,
// so it names no code.
export const TEXT_STAND_IN = String.fromCharCode(0xFDD0);

// A definition's code string with the content that is not code taken out, as
// `define()` and the readers that only judge a code string read it (a word or
// one character, the codes it names). A caption block is content wherever it
// stands, and is removed. With `texts`, an inline text is content too, which
// it is where the definition is read as a word or as one character, and the
// stand-in is left where it stood, so what is written on it (a position, a
// head marker) is still judged. A code string that writes neither mark holds
// neither, and is returned as written.
export function judgedCodeString(codeString, { texts = false } = {}) {
  if (!/[!{]/.test(codeString)) return codeString;
  const read = withoutReservedMarks(codeString);
  return aroundRegions(read, (region) => {
    if (region.kind === 'caption') return '';
    if (region.kind === 'text' && texts) return TEXT_STAND_IN;
    return read.slice(region.start, region.end);
  }, (code) => code);
}
