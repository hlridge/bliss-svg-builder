# Latin & Cyrillic

Integrate Latin and Cyrillic text into your Blissymbolics compositions.

## Overview

Prefix a letter with `X` to render it as a text character alongside Bliss symbols. A multi-letter code spells a whole run of text:

<Demo code="Xhello" title="Latin text: Xhello" />

This is useful for proper names and other words that are spelled rather than symbolized:

<Demo code="B464//XAnna" title="name (B464) + the spelled name Anna" />

Letters in the [supported set](#the-supported-set) render from outlines embedded in the library, so the output is self-contained: it looks the same everywhere, with no font needed where the SVG is displayed.

## Writing Latin text

Each letter is its own code: `Xa` through `Xz` and `XA` through `XZ`. A multi-letter code is shorthand for the letter sequence, so these two are the same composition written two ways, and `toString()` gives back the short one:

<Demo code="Xh/Xe/Xl/Xl/Xo" title="The same word, written letter by letter" />

Accented letters work the same way. The embedded set covers å/ä/ö and a wide selection of European accented letters (é, ñ, ü, ç, š, ł, ž, and more):

<Demo code="Xcafé" title="Accented letters: Xcafé" />

<Demo code="Xnaïve" title="Xnaïve" />

The BCI character codes `B29`-`B54` (a-z) and `B55`-`B80` (A-Z) are aliases for the basic Latin letters; they render identically and serialize as their X-code equivalents.

## Writing Cyrillic text

The Russian Cyrillic alphabet (а-я, А-Я, including ё/Ё) is fully covered by embedded outlines:

<Demo code="Xпривет" title="Cyrillic text: Xпривет" />

## Letters only

The X notation spells letters. Punctuation and digits have no X form, and a run is read as one code: `XAnna1` contains a digit, so the whole of `XAnna1` is reported as an unknown code and nothing from it renders. Write the letters on their own (`XAnna`), or write the whole text as an [inline text](/handbook/writing/inline-text), between two `!` marks, which takes digits and punctuation too:

<Demo code="!Anna1!" title="An inline text: !Anna1!" />

The one mark a run takes is a hyphen between two letters (`XAnna-Karin`), described [below](#letters-beyond-the-built-in-set).

## Spacing and styling

Letters in a run are spaced by `external-glyph-space` (default `0.8` grid units), and carry intrinsic kerning derived from their underlying font. See [Spacing](/handbook/writing/spacing) for details:

<Demo code="[external-glyph-space=1.5]||Xhello" title="Wider letter spacing" />

Styling options apply to letters like to any other glyph:

<Demo code="[color=green]XA/Xn/Xn/Xa" title="Character-level color on the first letter" />

## The supported set

Embedded outlines currently cover:

| Group | Characters |
|-------|------------|
| Basic Latin | a-z, A-Z |
| Nordic | å ä ö, Å Ä Ö |
| European accented letters | a wide selection from Latin-1 and Latin Extended-A (é, ñ, ü, ç, š, ł, ž, œ, and more) |
| Russian Cyrillic | а-я, А-Я, ё Ё |

The set can grow in minor releases. A letter outside it does not fail: it is drawn the way any text is, described next.

## Letters beyond the built-in set <Badge type="warning" text="Experimental" />

A run can hold a letter the X letters have no shape for, such as a Greek one, and a hyphen between two letters:

<Demo code="XAnna-Karin" title="A hyphen between letters: XAnna-Karin" />

Such a run is one character, and it is saved as written. Its letters are drawn as the same letters are in an [inline text](/handbook/writing/inline-text), in four steps, in this order:

1. The built-in letter shapes: the X letters, plus shapes for digits, punctuation and the hyphen.
2. A text drawer, where your app has handed the library one with `BlissSVGBuilder.setTextDrawer`.
3. In a browser page only, the device's own font, written as one `<text>` element.
4. Otherwise, an empty box for each letter nothing drew, and one `MISSING_LETTER_SHAPES` warning for the run.

[How Text Is Drawn](/handbook/writing/text-drawing) has the details. The hyphen has a built-in shape, so `XAnna-Karin` and `Xhello-world` draw as letter shapes, with no warning, wherever they are built. A Greek letter has none:

<Demo code="Xλόγος" title="Greek letters: Xλόγος" />

This example is drawn in your browser, so its Greek letters come from your device's own font. Built anywhere else, in Node or in a worker, and with no text drawer, the same input draws an empty box for each of its five letters and reports `MISSING_LETTER_SHAPES`, with the message `No letter shape for "λ", "ό", "γ", "ο", "ς" in an X code: each is drawn as an empty box.` A picture that holds a `<text>` element depends on the fonts of whatever shows it later. For a picture that is the same everywhere, hand the library a text drawer.

Because such a run is one character, `external-glyph-space` does not change the distances between its letters, just as it does not inside an inline text. A run that mixes letters with and without a shape stays one character and is saved as one code: `Xa/Xλ/Xb` is saved as `Xaλb`.

The X notation reads letters from the Latin, Greek and Cyrillic ranges; for Latin that includes Latin Extended-B, IPA Extensions and Latin Extended Additional, so pinyin such as `Xnǐhǎo` and Vietnamese such as `Xviệt` are read as runs, and their letters with no built-in shape take the steps above. `X` followed by a character outside them (a digit, a full stop) makes the whole token an unknown code, reported with an `UNKNOWN_CODE` warning. Letters written before that character belong to the same token and do not render on their own.

## Compatibility

X-code input keeps its meaning permanently: a string that parses today keeps parsing and keeps meaning the same text in every future version. The X notation is one of the library's two ways to spell text, beside [inline text](/handbook/writing/inline-text), and not necessarily its final one: the serialized form and the rendering mechanism may evolve in future releases, always release-noted, and a future mechanism may depend on a font being available where the SVG is generated. The letter B-codes (`B29`-`B80`) are stable like every B-code.
