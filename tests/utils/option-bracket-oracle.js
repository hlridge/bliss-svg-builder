/**
 * The option brackets of a code string, read by the bracket rule written out
 * by hand, one character at a time: the second reader the region scanner is
 * compared with. It shares nothing with the library's pattern, so a difference
 * between the two is a bug in one of them, never a copy of the same mistake.
 *
 * The rule: a bracket opens at a `[` and ends at the first `]` outside a
 * quote. Its entries are parted by each `;` outside a quote. A value is what
 * stands behind the first `=` of an entry, whitespace skipped. It is quoted
 * when its first character is a quote mark and the next quote mark of that
 * kind, a backslash taking the character behind it along, ends the value:
 * only whitespace stands between that mark and a `;`, a `]` or the end of the
 * string. Every other quote mark is an ordinary character. A `[` whose
 * bracket never ends opens nothing.
 *
 * The scanner also reads inline texts and caption blocks, which this reader
 * does not, so the comparison is made only on strings holding neither `{` nor
 * `!`.
 */

// The characters a pattern's `.` does not match: LF, CR, U+2028 and U+2029.
const LINE_BREAKS = new Set([10, 13, 0x2028, 0x2029].map((code) => String.fromCharCode(code)));

// Whether a value ends at `from`: only whitespace, then a `;`, a `]` or the
// end of the string.
const valueEndsAt = (text, from) => {
  let i = from;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i === text.length || text[i] === ';' || text[i] === ']';
};

// The index of the quote mark that closes the quote opened at `open`, or -1
// when the next mark of its kind is missing or does not end the value. A
// backslash takes the next character along, a line break excepted.
const closingQuoteOf = (text, open) => {
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === '\\') {
      if (i + 1 >= text.length || LINE_BREAKS.has(text[i + 1])) return -1;
      i++;
    } else if (text[i] === text[open]) {
      return valueEndsAt(text, i + 1) ? i : -1;
    }
  }
  return -1;
};

// The index behind the `]` that ends the bracket opened at `start`, or -1.
const bracketEndOf = (text, start) => {
  let beforeFirstEquals = true;
  let valueStartsHere = false;
  for (let i = start + 1; i < text.length; i++) {
    const character = text[i];
    if (character === ']') return i + 1;
    const opensQuote = valueStartsHere && (character === '"' || character === "'");
    const close = opensQuote ? closingQuoteOf(text, i) : -1;
    if (close !== -1) {
      i = close;
      valueStartsHere = false;
    } else if (character === ';') {
      beforeFirstEquals = true;
      valueStartsHere = false;
    } else if (character === '=' && beforeFirstEquals) {
      beforeFirstEquals = false;
      valueStartsHere = true;
    } else if (!/\s/.test(character)) {
      valueStartsHere = false;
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
