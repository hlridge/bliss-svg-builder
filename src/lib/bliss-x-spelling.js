/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { scanRegions } from "./bliss-text-scanner.js";
import { builtInLettersOf } from "./bliss-text-run.js";

// The letters an X run is written in, by Unicode block: Basic Latin, Latin-1
// Supplement and Latin Extended-A, Latin Extended-B, IPA Extensions, Greek,
// Cyrillic, Latin Extended Additional.
const X_RUN_LETTERS = 'a-zA-ZÀ-ſƀ-ɏɐ-ʯͰ-ϿЀ-ӿḀ-ỿ';
// The body of a run: letters, with a hyphen-minus allowed only between two of
// them (`Anna-Karin`).
const X_RUN_BODY = `[${X_RUN_LETTERS}]+(?:-[${X_RUN_LETTERS}]+)*`;
const X_RUN_BODY_PATTERN = new RegExp(`^${X_RUN_BODY}$`);

// Where the code that starts with an X ends: at a mark that parts characters,
// parts or options from code, a head marker, or a position.
const ENDS_A_CODE = new Set(['/', ';', '|', '^', ':']);

// What stands in for a run while the scanner is asked whether a text opens
// where the run is written.
const PROBE_TEXT = '!a!';

// What an option bracket or an inline text leaves in the code read after a
// run. A caption block leaves nothing: it is no code of the character.
const REGION_MARK = '#';

// What a text takes as its last letter does, so that the letters of a run
// stay one text before it: nothing, a head marker, the list that ends a word.
const TAKEN_BY_A_TEXT = /^\^?(?:;;.*)?$/;
// A `;` with something after it other than a second `;`: a part composed onto
// the character before it.
const COMPOSES_A_PART = /^;[^;]/;

const withoutWhitespace = (text) => text.replace(/\s/g, '');

/**
 * The text an X code names: the letters after the `X` where the code is one
 * X run and nothing else (`Xab` names "ab", `XAnna-Karin` "Anna-Karin"),
 * null for any other code. Asked where one code is held on its own, as a
 * composition object holds the code of a part or of a character; a string of
 * code is read by textSpellingOf.
 *
 * @param {unknown} code
 * @returns {string | null}
 */
export function textOfXCode(code) {
  if (typeof code !== 'string' || code[0] !== 'X') return null;
  const body = code.slice(1);
  return X_RUN_BODY_PATTERN.test(body) ? body : null;
}

// The X runs a code string could hold: an `X` in the code between the regions
// (whose content is not code), followed up to the end of its code by the body
// of a run and nothing else. Whitespace is not code and is read past. Nothing
// inside a code that is no run can start one, since a run starts its code.
const candidatesOf = (codeString, regions) => {
  const candidates = [];
  let i = 0;
  for (const { start: limit, end: resume } of [...regions, { start: codeString.length, end: codeString.length }]) {
    while (i < limit) {
      if (codeString[i] !== 'X') {
        i++;
        continue;
      }
      let end = i + 1;
      while (end < limit && !ENDS_A_CODE.has(codeString[end])) end++;
      const body = withoutWhitespace(codeString.slice(i + 1, end));
      if (X_RUN_BODY_PATTERN.test(body)) candidates.push({ start: i, end, body });
      i = end;
    }
    i = resume;
  }
  return candidates;
};

// The candidates that stand where a text may open and close, which is where
// a character or a part starts: the scanner is asked, with a text written in
// place of each, so that this module and the reader of the text spelling
// cannot disagree on where one stands. A region that starts where a text was
// written is that text, or a longer one that closes later and is none.
const textsAmong = (codeString, candidates) => {
  let probe = '';
  let at = 0;
  const probeStarts = [];
  for (const { start, end } of candidates) {
    probe += codeString.slice(at, start);
    probeStarts.push(probe.length);
    probe += PROBE_TEXT;
    at = end;
  }
  probe += codeString.slice(at);
  const textStarts = new Set(scanRegions(probe)
    .filter(({ start, end }) => end - start === PROBE_TEXT.length)
    .map(({ start }) => start));
  return candidates.filter((_, index) => textStarts.has(probeStarts[index]));
};

// The candidates that are runs. One that is no run stays in the code as
// written, with no `!` of its own, so a `!` before it that closes nowhere
// closes at the next text instead and takes that one in. The scanner is
// therefore asked again without the candidates it turned down, until every
// one left is a text among the others as written.
const runsAmong = (codeString, candidates) => {
  let runs = candidates;
  for (;;) {
    const texts = textsAmong(codeString, runs);
    if (texts.length === runs.length) return runs;
    runs = texts;
  }
};

// Each run with where it stands: in a later part of its character (`inPart`)
// or at its start, and with a bracket or a scope mark written before it there
// (`prefixed`, asked only of a run that starts a character). The first run of
// a character also gets what is written after it up to the end of that
// character, as code without whitespace (`after`: a later run leaves an X, a
// bracket or a text a mark, a caption block nothing); it is asked only of a
// run that starts its character.
const placed = (codeString, regions, runs) => {
  const regionAt = new Map(regions.map((region) => [region.start, region]));
  const placedRuns = [];
  let next = 0;
  let inPart = false;
  let prefixed = false;
  let first = null;
  let i = 0;
  while (i < codeString.length) {
    const region = regionAt.get(i);
    const character = codeString[i];
    if (runs[next]?.start === i) {
      const run = { ...runs[next], inPart, prefixed, after: '' };
      placedRuns.push(run);
      if (first) first.after += 'X';
      first ??= run;
      i = run.end;
      next++;
    } else if (region) {
      if (first && region.kind !== 'caption') first.after += REGION_MARK;
      prefixed = true;
      i = region.end;
    } else if (character === '/' || character === '|') {
      inPart = false;
      prefixed = false;
      first = null;
      i++;
    } else {
      if (first && !/\s/.test(character)) first.after += character;
      if (character === ';') inPart = true;
      else if (character === '>') prefixed = true;
      i++;
    }
  }
  return placedRuns;
};

// The pieces a run is written out as, in order. An X run of several built-in
// letters is that many characters, so each letter is a piece: the bracket
// before the run is its first letter's and what follows it its last letter's.
// Such a run with a part composed onto it is one piece (it is refused as the
// word it is), and so is a run with a hyphen or with a letter that has no
// built-in shape, which is written as one text; a run in a part is written in place.
//   alone - never in one text with a neighbour
//   apart - the last letter of its run, where a text would not take what
//           follows as that letter does
const piecesOf = (run) => {
  const letters = run.body.includes('-') ? null : builtInLettersOf(run.body);
  const single = [...run.body].length === 1;
  const whole = run.inPart || (!single && (letters === null || COMPOSES_A_PART.test(run.after)));
  const texts = whole || single ? [run.body] : letters;
  return texts.map((text, index) => ({
    run,
    text,
    index,
    alone: whole || (index === 0 && run.prefixed),
    apart: index === texts.length - 1 && !TAKEN_BY_A_TEXT.test(run.after),
  }));
};

// The pieces in rows of neighbours that nothing parts: the letters of one
// run, and those of the next run where only the `/` between two characters
// stands between them, so no mark, caption block or other code does.
const rowsOf = (codeString, runs) => {
  const rows = [];
  let previous = null;
  for (const piece of runs.flatMap(piecesOf)) {
    const neighbours = previous !== null && (previous.run === piece.run
      || withoutWhitespace(codeString.slice(previous.run.end, piece.run.start)) === '/');
    if (neighbours && !previous.alone && !piece.alone) rows.at(-1).push(piece);
    else rows.push([piece]);
    previous = piece;
  }
  return rows;
};

// The texts a row is written as. A row with a letter that has no built-in
// shape is one text, however its letters were written, since one source
// draws them all. Any other row is one text for each run, less a last letter
// written apart.
const textsOf = (row) => {
  if (row.some((piece) => builtInLettersOf(piece.text) === null)) return [row];
  const texts = [];
  for (const piece of row) {
    const text = texts.at(-1);
    if (text && text[0].run === piece.run && !piece.apart) text.push(piece);
    else texts.push([piece]);
  }
  return texts;
};

/**
 * A code string with every X run written as the inline text that means the
 * same: `XKarl` as `!Karl!`, `H;Xa` as `H;!a!`. An X run is `X` and letters,
 * a hyphen allowed between two of them, written where a character or a part
 * starts. Anything else is left as written, and so is every X inside an
 * option bracket, a caption block, an inline text and the list a `;;` opens.
 * A code string that holds no run is returned as written.
 *
 * A bracket before an X run of several letters is its first letter's only,
 * and a position after it its last letter's, where a text takes both for all
 * of its letters, so that letter is written apart (`[color=red]XKarl` as
 * `[color=red]!K!/!arl!`, `XKarl:2,3` as `!Kar!/!l!:2,3`). Single X letters
 * written one after another, with no bracket or mark between them, are one
 * text where one of them has no built-in shape (`Xa/Xλ` as `!aλ!`).
 *
 * @param {string} codeString
 * @returns {string}
 */
export function textSpellingOf(codeString) {
  // Most code strings write no X: they are not scanned at all.
  if (!codeString.includes('X')) return codeString;
  const regions = scanRegions(codeString);
  const runs = runsAmong(codeString, candidatesOf(codeString, regions));
  let spelling = '';
  let at = 0;
  for (const text of rowsOf(codeString, placed(codeString, regions, runs)).flatMap(textsOf)) {
    // What stands before a run is kept before its first text; a later text
    // of the same run is a character of its own.
    const [first] = text;
    spelling += first.index === 0 ? codeString.slice(at, first.run.start) : '/';
    spelling += '!' + text.map((piece) => piece.text).join('') + '!';
    at = text.at(-1).run.end;
  }
  return spelling + codeString.slice(at);
}
