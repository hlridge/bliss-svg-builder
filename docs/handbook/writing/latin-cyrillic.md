# Latin & Cyrillic

Integrate Latin and Cyrillic text into your Blissymbolics compositions.

## Overview

Write the letters between two `!` marks, as an [inline text](/handbook/writing/inline-text):

<Demo code="!hello!" title="Latin text: !hello!" />

This is useful for proper names and other words that are spelled rather than symbolized:

<Demo code="B464//!Anna!" title="name (B464) + the spelled name Anna" />

Letters in the [supported set](#the-supported-set) render from outlines embedded in the library, so the output is self-contained: it looks the same everywhere, with no font needed where the SVG is displayed.

Every letter is a character of its own, so `!hello!` is a word of five characters. [Inline Text](/handbook/writing/inline-text) describes all a text can hold and take; this page is about the letters that are built in, and about the older [X spelling](#the-x-spelling).

## Writing Latin text

Accented letters are written like any other. The embedded set covers å/ä/ö and a wide selection of European accented letters (é, ñ, ü, ç, š, ł, ž, and more):

<Demo code="!café!" title="Accented letters: !café!" />

<Demo code="!naïve!" title="!naïve!" />

The BCI character codes `B29`-`B54` (a-z) and `B55`-`B80` (A-Z) are the basic Latin letters as Bliss characters. Each renders as its letter does in a text, and is saved as that letter: `B29` is saved as `!a!`.

## Writing Cyrillic text

The Russian Cyrillic alphabet (а-я, А-Я, including ё/Ё) is fully covered by embedded outlines:

<Demo code="!привет!" title="Cyrillic text: !привет!" />

## Spacing and styling

Letters stand at the font's own spacing, with the font's kerning between pairs. `letter-space` makes every letter gap wider or narrower. See [Spacing](/handbook/writing/spacing#letter-spacing) for details:

<Demo code="[letter-space=0.7]||!hello!" title="Wider letter spacing: letter-space=0.7" />

Styling options apply to a letter like to any other character:

<Demo code="[color=green]!A!/!nna!" title="A colour on the first letter" />

## The supported set

Embedded outlines currently cover:

| Group | Characters |
|-------|------------|
| Basic Latin | a-z, A-Z |
| Nordic | å ä ö, Å Ä Ö |
| European accented letters | a wide selection from Latin-1 and Latin Extended-A (é, ñ, ü, ç, š, ł, ž, œ, and more) |
| Russian Cyrillic | а-я, А-Я, ё Ё |
| Digits and punctuation | the digits, the punctuation and the space of plain ASCII |

The set can grow in minor releases. A letter outside it does not fail: it is drawn the way any text is, described next.

## Letters beyond the built-in set <Badge type="warning" text="Experimental" />

A text can hold a letter the library has no shape for, such as a Greek one:

<Demo code="!λόγος!" title="Greek letters: !λόγος!" />

It is still one character for each letter. Where the letters that follow each other in a word are not all built in, they are drawn together, in the first of these ways that can draw them:

1. A text drawer, where your app has handed the library one with `BlissSVGBuilder.setTextDrawer`.
2. In a browser page only, the device's own font, written as a `<text>` element.
3. Otherwise letter by letter: a letter with a built-in shape as that shape, and an empty box for each letter nothing drew, with one `MISSING_LETTER_SHAPES` warning for the run.

[How Text Is Drawn](/handbook/writing/text-drawing) has the details.

The example above is drawn in your browser, so its Greek letters come from your device's own font. Built anywhere else, in Node or in a worker, and with no text drawer, the same input draws an empty box for each of its five letters and reports `MISSING_LETTER_SHAPES`, with the message `No letter shape for "λ", "ό", "γ", "ο", "ς" in an inline text: each is drawn as an empty box.` A picture that holds a `<text>` element depends on the fonts of whatever shows it later. For a picture that is the same everywhere, hand the library a text drawer.

`letter-space` acts on such letters too, except where a text drawer draws them: a drawer hands back the text as one finished outline, which keeps its font's own spacing.

## The X spelling

Before there were inline texts, a run of letters was written with an `X` before it: `XKarl`. That spelling is still read, and it means the same text:

<Demo code="XKarl//!Karl!" title="The same word in both spellings: XKarl and !Karl!" />

| Written | Is the text |
|---------|-------------|
| `XKarl`, or `XK/Xa/Xr/Xl` | `!Karl!` |
| `XAnna-Karin` | `!Anna-Karin!` |
| `Xλόγος` | `!λόγος!` |
| `[color=red]XKarl` | `[color=red]!K!/!arl!`: a bracket before a run of built-in letters is on its first letter |
| `XKarl:2,3` | `!Kar!/!l!:2,3`: a position after such a run is on its last letter |
| `[color=red]XAnna-Karin` | `[color=red]!Anna-Karin!`: a run with a hyphen, or with a letter that has no built-in shape, takes a bracket and a position as its text does |
| `XKarl^` | `!Karl!^` |

What changed for a program that used X codes:

- **A save writes the text spelling.** `toString()` and `toJSON()` never write an X code: `XKarl` is saved as `!Karl!`. Older saves that hold X codes are still read.
- **A letter has no code name.** Its `codeName` is empty; `char` gives the letter, and `isText` is true.
- **The X names are no definitions.** `getDefinition('Xa')` answers `null`, `isDefined('Xa')` answers `false`, and `listDefinitions()` lists none of them. A name of that shape is still reserved: `define()` refuses it, because written input of that shape is read as letters.
- **`external-glyph-space` is the older name of [`letter-space`](/handbook/writing/spacing#letter-spacing).** It is still read and keeps its meaning, and is saved as `letter-space`.

An X run is `X` followed by letters, with a hyphen allowed between two letters. It reads letters from the Latin, Greek and Cyrillic ranges; for Latin that includes Latin Extended-B, IPA Extensions and Latin Extended Additional, so pinyin such as `Xnǐhǎo` and Vietnamese such as `Xviệt` are read as letters. Digits and other punctuation have no X form, and a run is read as one code: `XAnna1` holds a digit, so the whole of `XAnna1` is reported as an unknown code with an `UNKNOWN_CODE` warning, and nothing from it renders. An inline text takes them all:

<Demo code="!Anna1!" title="An inline text: !Anna1!" />

## Compatibility

An X string keeps its meaning permanently: a string that reads today keeps reading, as the same letters in the same order, in every future version. What is promised is that meaning. The saved form is the text spelling, and how letters are drawn and spaced may be refined in a future release, always release-noted. The letter B-codes (`B29`-`B80`) are stable like every B-code.
