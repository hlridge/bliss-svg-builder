/**
 * The option brackets of a code string, read by the bracket rule written out
 * by hand, one character at a time: the second reader the region scanner is
 * compared with. It shares nothing with the library's reader, so a difference
 * between the two is a bug in one of them, never a copy of the same mistake.
 *
 * The rule: brackets come in pairs. A bracket opens at a `[` and ends at the
 * first `]` behind it that has no `[` of its own: each `[` on the way opens a
 * pair, and the next `]` closes that pair instead of the bracket. Nothing
 * else is read, no quote mark, no backslash and no `;`, so a pair inside a
 * bracket is part of its content. A `[` whose bracket never ends opens
 * nothing: it is an ordinary character, and the reading goes on behind it.
 *
 * The scanner also reads inline texts and caption blocks, which this reader
 * does not, so the comparison is made only on strings holding neither `{` nor
 * `!`.
 */

// The index behind the `]` that ends the bracket opened at `start`, or -1.
const bracketEndOf = (text, start) => {
  let pairsOpen = 0;
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === '[') {
      pairsOpen++;
    } else if (text[i] === ']') {
      if (pairsOpen === 0) return i + 1;
      pairsOpen--;
    }
  }
  return -1;
};

// Each bracket as [start, end, content], in input order.
export const optionBracketsOf = (codeString) => {
  const brackets = [];
  let i = 0;
  while (i < codeString.length) {
    const end = codeString[i] === '[' ? bracketEndOf(codeString, i) : -1;
    if (end === -1) {
      i++;
    } else {
      brackets.push([i, end, codeString.slice(i + 1, end - 1)]);
      i = end;
    }
  }
  return brackets;
};

// Whether the comparison applies: where a text or a caption could open, the
// scanner reads more than this reader does.
export const isComparable = (codeString) => !/[{!]/.test(codeString);
