/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { optionBracketEnds } from "./bliss-constants.js";
import { lettersOf } from "./bliss-text-run.js";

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
 * - `options`: an option bracket, `[...]`. It ends at the first `]` that has
 *   no `[` of its own, as every reader of a bracket reads it (see
 *   optionBracketEnds), so a pair of brackets inside it is part of it.
 * - `text`: an inline text, `!...!`. It opens where a character may start
 *   (at the start of the input or after `/` or `|`) and where a part may
 *   start (after a single `;`), with any whole option brackets written there
 *   stepped over, and the `>` that scopes one to a part: one `>` after a
 *   bracket, or one written bare before everything else. It never opens in
 *   the list a `;;` opens (two `;` with nothing but whitespace between
 *   them), which runs to the end of its character: a `!` first in that list
 *   has a meaning of its own. It closes at the first `!` followed by `/`,
 *   `;`, `^`, `:`, `{` or the end of the input. An empty or unclosed one is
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
  const bracketEnds = text.includes('[') ? optionBracketEnds(text) : [];
  const regions = [];
  const addRegion = (kind, start, close) => {
    regions.push({ kind, start, end: close + 1, content: text.slice(start + 1, close) });
    return close + 1;
  };
  // Whether a text may open here: nothing but option brackets, their scope
  // mark and whitespace stands between here and where a character or a part
  // starts.
  let textMayOpen = true;
  // What stands there already: a bracket last, and a scope mark at all. One
  // `>` scopes one bracket, and a bare one stands only before everything else.
  let afterBracket = false;
  let scopeMarked = false;
  // The `;` written in a row, whitespace skipped, and whether two of them
  // have opened the list that runs to the end of this character.
  let semicolons = 0;
  let inIndicatorList = false;
  const startsHere = (mayOpen) => {
    textMayOpen = mayOpen;
    afterBracket = false;
    scopeMarked = false;
  };
  let i = 0;
  while (i < text.length) {
    const character = text[i];
    if (/\s/.test(character)) {
      i++;
      continue;
    }
    if (character === '[') {
      if (bracketEnds[i] !== -1) {
        // A bracket is stepped over: a text may open after it exactly where
        // one could have opened before it.
        i = addRegion('options', i, bracketEnds[i] - 1);
        afterBracket = true;
        semicolons = 0;
        continue;
      }
    } else if (character === '!' && textMayOpen && textClose[i + 1] > i + 1) {
      i = addRegion('text', i, textClose[i + 1]);
      startsHere(false);
      semicolons = 0;
      continue;
    } else if (character === '{' && captionClose[i + 1] !== -1) {
      i = addRegion('caption', i, captionClose[i + 1]);
      startsHere(false);
      semicolons = 0;
      continue;
    }
    if (character === '/' || character === '|') {
      inIndicatorList = false;
      semicolons = 0;
      startsHere(true);
    } else if (character === ';') {
      semicolons++;
      if (semicolons > 1) inIndicatorList = true;
      startsHere(!inIndicatorList);
    } else if (character === '>' && textMayOpen && (afterBracket || !scopeMarked)) {
      afterBracket = false;
      scopeMarked = true;
    } else {
      startsHere(false);
      semicolons = 0;
    }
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

// How many characters an inline text is: one for each letter, whatever draws
// them. A text of no letter is still written where one character stands.
export const characterCountOfText = (text) => Math.max(1, lettersOf(text).length);

// What an option bracket is left as where a code string is read for its code
// only: the bracket, emptied.
export const EMPTIED_BRACKET = '[]';

// A definition's code string with the content that is not code taken out, as
// `define()` and the readers that only judge a code string read it (a word or
// one character, the codes it names). What an option bracket holds is
// content: the bracket is left where it stands, emptied, so a `/`, a `;`, a
// `:` or a `^` in a value is never judged, and where the bracket stands and
// whether a `>` follows it still is. A caption block is content wherever it
// stands, and is removed. An inline text is content too: a stand-in is left
// for each character it is, with the `/` that parts characters between them,
// so a text of several letters is judged as the word it is, and what is
// written on a text (a position, a head marker) is still judged. The
// reserved characters are replaced in every answer, so a typed stand-in never
// passes for a text; a code string that writes no mark of the three holds no
// content, and is otherwise returned as written.
export function judgedCodeString(codeString) {
  const read = withoutReservedMarks(codeString);
  if (!/[!{[]/.test(read)) return read;
  return aroundRegions(read, (region) => {
    if (region.kind === 'caption') return '';
    if (region.kind === 'text') return new Array(characterCountOfText(region.content)).fill(TEXT_STAND_IN).join('/');
    return EMPTIED_BRACKET;
  }, (code) => code);
}

// The inline texts a code string writes, in the order written: each as it
// stands between its marks, and what it holds.
export function textsOf(codeString) {
  if (!codeString.includes('!')) return [];
  const read = withoutReservedMarks(codeString);
  return scanRegions(read).filter((region) => region.kind === 'text')
    .map((region) => ({ written: read.slice(region.start, region.end), content: region.content }));
}
