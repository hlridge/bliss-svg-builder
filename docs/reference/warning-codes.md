# Warning Codes

When the builder encounters a problem it can recover from, it renders everything that is valid and reports the problem in `builder.warnings`.

For the workflow of checking errors and warnings in code, including which calls throw versus warn, see [Error Handling](/reference/api-documentation#error-handling).

Each warning is an object with three fields:

```js
const builder = new BlissSVGBuilder('B431;ZZ9');
builder.warnings;
// [{ code: 'UNKNOWN_CODE',
//    message: 'Unknown or invalid code: "ZZ9"',
//    source: 'ZZ9' }]
```

- `code` — a stable identifier from the list below (the `WarningCode` type in TypeScript)
- `message` — a human-readable description, including how to fix the input
- `source` — the part of your input the warning is about. Its shape follows the code rather than one rule, so match on `code` first and read `source` as scoped to what that code reports. For an attribute it is usually the **key on its own**, prefix included, where the attribute itself is what is wrong (a refused name, `content--xmlns`; a key whose value cannot take effect where it landed, `grid--stroke`; the losing half of a collision, `grid-sky-color`), and usually the **option as written** where the option is (a refused value, `stroke-width=-2`; a key at a scope that cannot use it, `grid--opacity=0.3`). Other codes point at the spelling they are about: several option names comma-separated (`margin, crop-top`), a coordinate suffix (`:1`), a whole bracket (`[color=red]`), or, where the input could not be read as a code at all, the token as written (`B291[x=1]`). It is empty only where the report is about a computed result that no key you wrote produced, and the message stands on its own there

Match on `code` in application logic; `message` texts may be refined between releases. The list below can grow in minor releases (existing code meanings never change within a major version), so handle unrecognized codes gracefully.

## Naming Scheme

The prefix tells you what kind of problem occurred:

| Prefix | Meaning |
|--------|---------|
| `MALFORMED_` | Input did not parse in the required shape |
| `OUT_OF_RANGE_` | A number, written or computed, outside what the format can carry |
| `MISPLACED_` | A well-formed token in the wrong position |
| `MULTIPLE_` | More than one where only one is allowed; each code says which one survives |
| `DUPLICATE_` | The same identifier used twice |
| `UNKNOWN_` | An unrecognized reference |
| `MISSING_` | The input is fine; a resource needed to draw it, such as the shape of a letter, is absent |
| `DROPPED_` | Something discarded during an operation |
| `UNSUPPORTED_` | Valid input for a feature that is not implemented yet |
| `NOOP_` | A mutation call that had no effect |
| `UNSAFE_` | Refused by a safety gate rather than by the grammar |
| `RESERVED_` | Refused because the name belongs to the library |
| `AMBIGUOUS_` | Read as written and kept, where the same characters have a second likely meaning |
| `…_AS_…` | An illegal operand in a slot (e.g. a word used as a part) |

## Malformed Input

### `MALFORMED_GLOBAL_OPTIONS`

Text before `||` that is not a valid `[options]` bracket and nothing else. The options are ignored; the content renders.

```
color=red||B313             →  renders B313, the misspelled options are ignored
[color=red]abc||B313        →  renders B313: text stands between the bracket and its bar
[svg-title=Well done :]]||B313  →  renders B313 with no title
```

Correct form: `[color=red]||B313`.

The last line is a bracket on its own in a value: the `]` of the smiley ends the option bracket, and the real `]` is left between the bracket and its bar. [Brackets in a value come in pairs](/handbook/syntax-options/options-system#option-values); one on its own is written `\u005D` or `\u005B` inside quote marks, as the message says: `[svg-title="Well done :\u005D"]||B313`.

### `MALFORMED_GROUP_OPTIONS`

Same as above at word scope: text before `|` that is not a valid `[options]` bracket.

```
color=red|B313         →  renders B313
```

Correct form: `[color=red]|B313`.

Text between the bracket and its `|`, and a bracket on its own in a value (`[caption=Well done :]]|B313`), are reported the same way as at global scope.

A word takes its options once, before its first `|`. A later `|`, or a `||` after the global options, written right after an option bracket at the start of a character marks that bracket as an option out of place (see [`MISPLACED_GROUP_OPTION`](#misplaced-group-option) and [`MISPLACED_GLOBAL_OPTION`](#misplaced-global-option)). Anywhere else, after a code, next to a `/` or at the end of the word, it is a syntax error: the whole word is dropped from render and from both `toString()` and `toJSON()`, and this warning, whose `source` is the word as written, is its only trace.

```
[color=red]|B313/B291|B431   →  renders nothing, source "[color=red]|B313/B291|B431"
[color=red]||B313||B431      →  renders nothing, source "B313||B431"
```

Correct form: one `|` per word, right after its options: `[color=red]|B313/B291/B431`.

### `MALFORMED_WORD_INDICATOR`

A structurally invalid `;;`: it must be the trailing part of a word. The whole word is dropped from render and from both `toString()` and `toJSON()` (malformed syntax is not content; the warning is its only trace).

```
B313;;B81/B1103        →  ;; is not at the end of the word
```

Correct form: `B313/B1103;;B81`.

The `applyIndicators()` overlay channel (group handle or object input) fires it too for a code carrying a character separator (a top-level `/`, e.g. `B81:1,2/B431`): the `;;` slot cannot hold such a code, so it is rejected and the existing overlay stays.

### `MALFORMED_COORDINATES`

A `:` suffix that is not a valid coordinate pair. The whole character is dropped from render and from both `toString()` and `toJSON()`: a malformed part fails the entire character, since keeping the rest could silently form a different valid character.

```
B313:abc               →  not numbers
```

Correct forms: `B313:2,4`, `B313:2`, `B313:,4`.

A suffix holding a number too large for JavaScript to hold (`B313:1e400`) loses only that axis instead, as the position option below does, and the character renders.

The same code covers a position **option** whose value is not a number, at any scope. There the option alone is ignored and the content still renders, because a broken decoration should not destroy valid content:

```
[x=abc]B313            →  warns, renders B313 unmoved
[x=abc]>B313:3,7       →  warns, the part keeps the 3,7 written beside it
[x]B313                →  warns: a bare key carries no value to position with
```

And it covers an `x`/`y` written beside an element in a composition object, which is the third way to state a position. The value is read as a number where it can be, so a numeric string means the number it spells; anything that cannot be a coordinate is reported, the axis is dropped, and the rest of the composition renders:

```js
{ codeName: 'C8', x: '3' }     //  placed at 3, no warning
{ codeName: 'C8', x: 'abc' }   //  warns "x=abc", renders C8 unmoved
{ codeName: 'C8', x: true }    //  warns "x=true": a switch is not a position
{ codeName: 'C8', x: null }    //  warns "x=null": nothing was written, not a 0
```

Only a number or text that spells one is read as a coordinate, the same rule the numeric options follow. A `null`, a list such as `[5]`, or blank text is refused rather than read as the number JavaScript would make of it, because a position of 0 is not the same as no position: it places the element at its own origin.

### `MALFORMED_KERNING_VALUE`

An `RK:`/`AK:` kerning marker carrying a value that is not a finite number. The marker reads a number exactly as the option spelling does, so a decimal is fine, positive or negative, with or without an exponent (`RK:-1.5`, `RK:1e3`). The marker is ignored; the characters render at normal spacing.

```
B313/RK:x/B431         →  renders both characters, default spacing
```

The same code covers a kerning option given something that is not a number, including a `null` or a list handed over from JavaScript.

### `MALFORMED_ELEMENT`

A composition object (the object `toJSON()` returns, handed back to the constructor) holds something of the wrong shape where a word, a character or a part belongs. An entry of a list that is not an object (a number, a string, `null`, a list), or that is inside itself (a circular reference, which no save can write), is left out, and a part takes its whole character with it, since the parts left could form a different character. A `glyphs` or `parts` that is not a list leaves out the word or character holding it, and a `groups` that is not a list leaves the composition with no words, keeping its options. The `source` is where it sits in the object.

```js
new BlissSVGBuilder({ groups: [5, { glyphs: [{ parts: [{ codeName: 'B313' }] }] }] })
// renders B313, warns "groups[0]"

new BlissSVGBuilder({ groups: [{ glyphs: [
  { parts: [{ codeName: 'B313' }] },
  { parts: [{ codeName: 'H' }, 'C8'] },
] }] })
// renders B313, warns "groups[0].glyphs[1].parts[1]"
```

A `groups` or `glyphs` list that is missing, `null` or `undefined` is not reported: it is read as empty, so `{}` reads as an empty composition.

A part holding a `text` is an [inline text](/handbook/writing/inline-text) (`{ text: 'Karl' }` is `!Karl!`, read as its four letters), and only a text the string form can write between its `!` marks is read. One that is empty, is not a string, or holds a `!` followed, after any spaces, by `/`, `;`, `^`, `:` or `{` leaves its character out. A later part of a character can hold a text of one letter; a text of several letters there is a word in a part, reported with [`WORD_AS_PART`](#word-as-part). A word's `text` field, where an earlier `toJSON()` kept a `{...}` block, is read as the word's caption; one that is not a string is left out, and the word renders:

```js
new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text: '' }] }] }] })
// renders nothing, warns "groups[0].glyphs[0].parts[0]"

new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ codeName: 'B313' }, { text: 42 }] }] }] })
// renders nothing, warns "groups[0].glyphs[0].parts[1]"

new BlissSVGBuilder({ groups: [{ text: 5, glyphs: [{ parts: [{ codeName: 'B313' }] }] }] })
// renders B313, warns "groups[0].text"
```

### `MALFORMED_QUOTED_VALUE`

An [option value](/handbook/syntax-options/options-system#option-values) written in a bracket that starts with a quote mark and is not one value wrapped in a pair of that mark. The option is refused: it is left out of the picture and of both `toString()` and `toJSON()`, and everything else is drawn. Its `source` is the option as written:

```
[caption='tis]|B313            →  B313 with no caption; source "caption='tis"
[svg-title="red]||B313         →  no title; source "svg-title="red"
[color=red;caption='tis]|B313  →  a red B313 with no caption
```

A value that starts with a quote mark is one wrapped value or it is refused, and that is decided inside the value's own bracket: an option bracket ends at its own `]` whatever the quote marks, so nothing written later changes the verdict. The message gives the spelling to write, the value wrapped in quote marks: `[caption="'tis"]`. A [caption](/handbook/writing/captions) can also be written as a block, which needs no quotes: `B313{'tis}`.

A quote mark anywhere else in a value (`it's`, `the dogs'`) is an ordinary character. A value given as data, in an options object or with `setOptions()`, is never refused for its quote marks: a save writes it wrapped.

## Values Out of Range

Every option follows one rule: the value you write is either used exactly as written or refused and reported. Nothing is quietly substituted. When a value is refused, nothing is written in its place, so the option falls back to what it would have been if you had never written it.

### `INVALID_OPTION_VALUE`

A value the option cannot use: something that is not a number where a number is needed, a word that an option taking a fixed set of words does not take (`background-area` and `link-area` take `box` or `ink`, in lower case), or something with no text form at all where the value is written into the picture.

```
[crop-top=aut0]||B291        →  warns, the picture is not cropped
[stroke-width=abc]||B291     →  warns, the default 0.5 is drawn
[link-area=INK;href=#a]B291  →  warns, the link keeps its whole area
[margin]||B291               →  warns, the default margin is used
[margin=]||B291              →  warns, the default margin is used
[background]||B291           →  warns, no background is drawn
[key]B291                    →  warns, the character keeps its own key
```

The last four are the cases worth knowing about: writing the key with no value at all is refused too, on every option of the library that takes a number, a word, a color or a title, and on `key`, the name an element is found by. A bare `[margin]` used to set a margin of 1 and `[margin=]` a margin of 0, neither of which you asked for, a bare `[background]` painted the background with the word `true`, and a bare `[key]` named the element `true`. An empty `[background=]` is not refused: it is a transparent background.

The second kind only reaches the library from JavaScript, since a value written in a bracket is always text. An object, an array, a `null` or an `undefined` handed to an option that writes text used to be put into the picture as whatever JavaScript made of it: `{ color: null }` painted `stroke="null"`, and an object given to `svg-title` or `aria-label` arrived as `[object Object]`. Those are refused now, and the option falls back the same way a refused number does.

You get the same warning however the value reaches the option: in a composition object, as the builder's second argument, through `setOptions()`, or in a definition's own default options. It is reported once and is not stored, so it is absent from `toString()` and `toJSON()`, and a composition saved and reloaded draws the same picture. If the key's name is refused as well, you are told about the name instead, with [`UNSAFE_ATTRIBUTE_NAME`](#unsafe-attribute-name), [`RESERVED_ATTRIBUTE_NAME`](#reserved-attribute-name) or [`UNKNOWN_LAYER`](#unknown-layer), and the key is not stored either.

A value that *is* text but wrong for the option is kept instead, because you can read it and correct it. `[crop=nope]` and a bare `[background]` are each reported, ignored when drawing, saved with the composition, and reported again each time that composition is loaded. A bare `[key]` is kept and reported the same way while the composition holds it, but like any key it is not saved, so a saved composition loads without it.

The [caption](/handbook/writing/captions) options keep a wrong value the same way. `caption-position` takes `bottom` or `top`, and `caption-fallback` takes `push`, `stay`, `flip-push` or `flip-stay`, all in lower case; `caption-size`, `caption-offset` and `caption-span` need a number; and `caption` written with no value has no text to draw:

```
[caption-position=left]||B313{hi}   →  warns, the caption stays under the word
[caption-fallback=PUSH]||B313{hi}   →  warns, the caption keeps the default
[caption-size=abc]||B313{hi}        →  warns, the caption is drawn at the default size
[caption]|B313                      →  warns, no caption is drawn
```

An empty `[caption=]` is not refused: it is a blank caption, which draws nothing and is saved as `{}` after its word.

### `OUT_OF_RANGE_OPTION_VALUE`

A numeric option given a well-formed number that nothing can use: an infinity anywhere, or a negative value where the quantity is a length.

```
[stroke-width=-2]||B291         →  warns, the default 0.5 is drawn
[stroke-width=Infinity]||B291   →  warns, the default 0.5 is drawn
[svg-height=-10]||B291          →  warns, the height is left alone
[margin=-5]||B291               →  no warning, the margin is honoured
```

The last line is the distinction: a length is a distance, and nothing can draw a negative one, so it is refused. A margin or a crop is an offset, and a negative one means something (it pushes the viewBox outwards instead of pulling it in), so it is honoured.

Two caption options draw the line elsewhere. A `caption-size` is refused at 0 or less, since no text can be drawn at that size, and a `caption-span` that is not a whole number of 1 or more, since it counts words. A `caption-offset` is an offset like a margin, so a negative one is honoured: it moves the caption toward the symbols.

```
[caption-size=0]||B313{hi}           →  warns, the caption is drawn at the default size
[caption-span=1.5]|B313{hi}//B291    →  warns, the caption covers its own word
[caption-offset=-2]||B313{hi}        →  no warning, the caption moves toward the symbol
```

For both codes the written value is kept in the composition, so it survives `toString()` and reports again when the composition is parsed back.

### `OUT_OF_RANGE_COMPUTED_GEOMETRY`

The other side of that rule: every value was accepted, and the size they work out to is what nothing can carry. Two very large numbers can add up past the largest number JavaScript holds, and the `width` and `height` on the root are six times the viewBox, so a value that is fine on its own can still overflow once it is multiplied.

```
[margin=1e308]||B291        →  warns, the picture is sized as if no margin were written
[crop-top=1e308]||B291      →  no warning, an empty picture at a far-off origin is valid SVG
[caption-size=1e308]||B313{hi}  →  warns, the caption is drawn at the default size
```

Only a size that cannot be written down is refused. A merely enormous one is yours to write.

Every option that sizes the picture is dropped together, since the overflow belongs to the result rather than to any one of them, and `source` names the ones you wrote, comma-separated.

Some of it cannot be repaired that way, and those cases are reported rather than fixed. A spacing (`char-space`, `word-space`, `letter-space`), a glyph position, or a kerning value widens the composition itself, which is measured before the size is judged, so dropping the options that size the picture cannot undo it and the picture still carries the size that overflowed. A spacing is named in `source` all the same, since it is a value that sizes the picture and is therefore worth looking at. It is not a claim that it caused the overflow: a position or a kerning value belongs to one element rather than to the canvas, so nothing about it reaches `source`, and where one of those is the real cause the spacing beside it is named instead. Where no sizing option was written at all, `source` is empty. Either way the fix is to write a smaller value, whether that is the option named or the position or kerning that spread the composition.

### `OUT_OF_RANGE_CAPTION_SPAN`

A `caption-span` that counts past the last word. The count is kept as written, and the [caption](/handbook/writing/captions) covers the words there are. Its `source` is the option as written:

```
[caption-span=3]|B313{hi}//B291   →  the caption covers B313 and B291; "caption-span=3" is kept
```

A count that is no whole number of 1 or more (`0`, `1.5`, `abc`) is refused instead, with [`OUT_OF_RANGE_OPTION_VALUE`](#out-of-range-option-value) or [`INVALID_OPTION_VALUE`](#invalid-option-value).

## Misplaced Tokens

These fire when a well-formed token is attached to a unit whose granularity does not match. The token is dropped, the content still renders, and a dropped token is not re-emitted by `toString()`. [`MISPLACED_CAPTION`](#misplaced-caption) is the exception: it keeps nearly everything it reports.

### `MISPLACED_HEAD_MARKER`

A head marker (`^`) on a code that expands to multiple characters, or on a space. `^` designates a single character as the word's head — a multi-character expansion has no single character to mark, and a space cannot be a head — so it is dropped.

```
MYWORD^                →  renders the word, marker dropped
TSP^                   →  renders the space, marker dropped
```

Mark a single character instead: `B313^/B1103`.

### `MISPLACED_CHARACTER_INDICATOR`

A `;` indicator on a code that expands to a whole word. `;` composes onto a single character; there is no single character for the indicator to land on. `applyIndicators()` on a glyph handle fires it too for a code spanning multiple characters (a top-level `/`).

```
MYWORD;B81             →  renders the word, indicator dropped
```

Use a word-level indicator instead: `MYWORD;;B81`.

### `MISPLACED_WORD_INDICATOR`

A word-level indicator (`;;`) on a space. A space carries no part of speech, so there is nothing for the indicator to modify: the whole overlay (including a `;;!` strip) is dropped and the space still renders.

```
TSP;;B81               →  renders the space, indicator dropped
```

Attach it to a word instead: `B313;;B81`.

It is also reported for a word whose head glyph has a part after one of its indicators. That happens when an indicator is kept before a part you positioned (see `MISPLACED_INDICATOR_PART`) and is not the character's first part: the character then has no indicators at its end for the word's indicator to join, so it is not applied. It stays in the saved string and is reported again when read back.

```
B291;B86;C8:0,0;;B97   →  renders B291;B86;C8:0,0, B97 not applied
```

### `MISPLACED_PART_OPTION`

A part option (`[opts]>`) on a code that expands to a whole word. `>` binds an option to a single part.

```
[color=red]>MYWORD     →  renders the word, option dropped
```

Use the scope that matches what you mean, e.g. `[color=red]||MYWORD`.

### `MISPLACED_CHARACTER_OPTION`

A character option where no single character can take it: on a code that expands to a whole word, or a bracket without `>` inside a `;`-part slot (a bracket without `>` is a character option by syntax; a part takes `[opts]>`).

```
[color=red]MYWORD      →  renders the word, option dropped
B291;[color=red]B81    →  renders both parts, option dropped
```

A character option is valid only on a single character (a B-code, a composed character, or a code resolving to one). To style a single part, use the part scope: `B291;[color=red]>B81`.

### `MISPLACED_GROUP_OPTION`

A word option (`[opts]|`) on a code that expands to multiple words. The option is dropped and all the words render.

```
[color=red]|MYPHRASE   →  renders all words, option dropped
```

Written multi-word content is different: in `[color=red]|B313//B431` the bracket binds the first word by syntax, which is valid.

A word option written inside a word, as a bracket and `|` at the start of a character after the word's own options, is reported here too, with the bracket and its `|` as `source`. It is left out without its options being read, and the word renders:

```
[color=red]|B313/[color=blue]|B431   →  renders as [color=red]|B313/B431
```

### `MISPLACED_GLOBAL_OPTION`

A canvas-wide option key placed at word, character, or part scope. These keys configure the whole SVG, so they only take effect at global scope (`[opts]||`); anywhere else the key is dropped and the content renders unchanged.

```
[margin=2]B313         →  renders B313, margin dropped
[grid]|B313//B431      →  renders both words, grid dropped
```

A whole global option bracket written after the start of the input, as a bracket and `||` at the start of a later word or of a character inside one, is reported here too, with the bracket and its `||` as `source`. It is left out without its options being read, and the content renders:

```
[grid]||B313//[color=red]||B431   →  renders as [grid]||B313//B431
```

The canvas-wide keys: `margin`/`margin-*`, `crop`/`crop-*`, `grid`, `grid-shift` and all `grid-*` colors and stroke widths, `background-top`, `background-mid`, `background-bottom`, `center`, `min-width`, `char-space`, `word-space`, `letter-space` (and its older name `external-glyph-space`), `svg-title`, `svg-desc`, `svg-height`, `error-placeholder`.

The report is the same however the key reaches that scope: a bracket, a bracket inside a custom code's `codeString`, a composition object, `setOptions()` or the options of an adding or replacing method, and `setTransientOptions()`. Only the last sentence of the message changes, to say where the key goes in the notation you were using:

```js
const builder = new BlissSVGBuilder('B313');
builder.glyph(0).setOptions({ marginTop: 3 });
// MISPLACED_GLOBAL_OPTION, source 'margin-top=3':
// "Global option (margin-top=3) ignored at character level: it configures
//  the whole SVG. Pass it to builder.setOptions() to apply it globally."
builder.toString();  // 'B313'
```

The next two codes, `MISPLACED_KERNING_OPTION` and `MISPLACED_LAYER_OPTION`, follow the same rule.

### `MISPLACED_KERNING_OPTION`

The mirror image of the one above: a kerning option (`relative-kerning`, `absolute-kerning`, in either the kebab or camel spelling) written at part, word, or global scope. Kerning is the gap **before a character**, so those scopes have nothing for it to do; the key is dropped and the content renders unchanged. An `RK:`/`AK:` marker with no character after it, at the end of the input, is reported here too, quoting the marker: it has no gap to set, so it is dropped. (A marker before a space is the space's, reported by [`MISPLACED_SPACE_DECORATION`](#misplaced-space-decoration).)

```
[relative-kerning=3]>B291   →  renders B291, kerning dropped
[absolute-kerning=4]||B291  →  renders B291, kerning dropped
B291/AK:4                   →  renders B291, the marker dropped: no character follows it
B99/[relative-kerning=3]B291 →  valid: character scope is where kerning lives
```

Any other option in the same bracket is kept, so `[relative-kerning=3;color=red]>B291` still renders the part in red.

The builder's own options argument is global scope, so kerning handed to it is reported too: `new BlissSVGBuilder('B291', { relativeKerning: 3 })` warns and does not kern. Set it on the character instead, with `builder.glyph(0).setOptions({ relativeKerning: 3 })`. The one route with its own answer is `setTransientOptions()`, which cannot carry kerning at any scope and reports [`MISPLACED_TRANSIENT_OPTION`](#misplaced-transient-option) instead.

Dropping it is what keeps it out of the drawing. An option key the library does not recognize at a given scope is passed through to the SVG as an attribute (that is what `[data-*]` options are for), so leaving a misplaced kerning option in place would put `relative-kerning="3"` into the output, where it means nothing to any renderer. An unrecognized key still passes through, warning-free, exactly as before.

### `MISPLACED_LAYER_OPTION`

A target-prefixed option (`grid--opacity`, `content--color`, `grid-line--sky--stroke`, anything with a `--` in its key) written at part, word, or character scope. The parts it can name belong to the document as a whole, so below global scope there is nothing for the key to reach; it is dropped and the content renders unchanged. This code's name is older than the vocabulary: what it calls a layer is what the handbook calls a [target](/handbook/syntax-options/svg-pass-through#targeting-one-part-of-the-picture), and they are the same thing.

```
[grid--opacity=0.3]|B291   →  renders B291, the prefixed key dropped
[grid;grid--opacity=0.3]||B291 →  valid: global scope is where these parts live
```

Any other option in the same bracket is kept, so `[grid--opacity=0.3;fill=red]|B291` still renders the word filled red.

One target is the exception: `element-background--` names the [backgrounds of words, characters and parts](/handbook/appearance/backgrounds-accessibility#classes-and-keys), so on a word, character or part it is kept and styles the backgrounds inside that element:

```
[element-background--rx=1;background=yellow]B291  →  valid: rounds that character's box
```

Dropping it is what keeps it out of the drawing. An unrecognized key is passed through to the SVG as an attribute, so leaving the prefixed key in place would put `grid--opacity="0.3"` into the output, where it means nothing to any renderer. To style just that element, write the attribute without a prefix.

When the key would be refused at global scope as well, because of its name, you get that refusal instead of this warning, since moving the key would only trade one warning for the other. The key is dropped all the same:

```
[nosuch--fill=x]B291      →  UNKNOWN_LAYER: names no target the library knows
[content--onclick=x]B291  →  UNSAFE_ATTRIBUTE_NAME: an event handler
[content--xmlns=x]B291    →  RESERVED_ATTRIBUTE_NAME: xmlns is refused everywhere
```

An `element-background--` key with a refused name gets the same report but is kept, as it would be at global scope: `[element-background--onclick=x]B291` reports `UNSAFE_ATTRIBUTE_NAME` and stays in `toString()`.

### `MISPLACED_CONTAINER_ATTRIBUTE`

An attribute written on one of the three container targets, `background--`, `grid--` or `root--`, under a name that the container's own drawing writes on what it holds. The attribute is emitted exactly as written and then never shows. Two mechanisms produce that one outcome: a paint name is passed down to what the container holds, which sets its own and so beats it, while a geometry name is inert on a group, which carries none. The message states what the two share, that the inner value is the one that takes effect, and names the target that reaches it:

```
[grid;grid--stroke=red]||B291                     →  points at grid-line--stroke
[background=beige;background--fill=red]||B291     →  points at background-zone--fill
[color=red;root--stroke=blue]||B291               →  red strokes; points at content--stroke
```

The names, per container:

| Target | Names it covers | Write instead |
|--------|-----------------|---------------|
| `grid--` | `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `d` | `grid-line--` |
| `background--` | `x`, `y`, `width`, `height`, `stroke`, `fill` | `background-zone--` |
| `root--` | `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin` | `content--` |

The rule behind those lists is "every name the container's own drawing writes on its children", which is why `rx` and `opacity` are absent (nothing writes them on a child, so `grid--opacity` fades the grid as a unit and `background--rx` is simply inert), and why `shape-rendering` is absent too: the grid group carries that one itself, so a written value replaces it rather than being shadowed. One caveat the list cannot express is that the library also ships an inline `@supports` rule setting `shape-rendering` on the grid lines in WebKit, and a CSS rule beats a value inherited from the group, so in Safari the lines keep theirs. `class` is the single exception to the rule: every child carries one, but so does the group, and a `class` you write there merges with the group's own name.

Nothing is dropped. The value is emitted where you asked for it, so `toString()` returns what you wrote and the warning comes back with it; only the silence about it goes. The report is about the name and the place, not about what the picture ended up looking like, and it is silent when the container is not drawn at all: `[grid--stroke=red]||B291` without `grid` says nothing, exactly as `[grid-color=red]` says nothing there.

### `MISPLACED_SPACE_DECORATION`

A coordinate (`:x,y`), a scope-valid option (`[opts]`, `[opts]>`, or `[opts]|`) or a kerning value on a space (`TSP` or `QSP`). A space is a pure word-separator with no ink to position or style, so the decoration is dropped and the space keeps its identity and width.

```
QSP:1,2                →  renders a plain quarter-space, coordinate dropped
[x=1]>QSP              →  the same: a part's position is its coordinate, however it is written
[color=red]|TSP        →  renders a plain space, option dropped
B313/AK:10//B291       →  renders B313//B291, the marker dropped
B313/[relative-kerning=3]QSP →  renders B313/QSP, kerning dropped
```

Kerning is the gap before a character, and a space is not one, so an `RK:`/`AK:` marker whose next element is a space is reported here, as is a kerning option written on one. Each is quoted as written, once: the marker (`AK:10`), or the whole bracket it sits in (`[relative-kerning=3;color=red]`).

A global-only option key on a space (`[grid]|QSP`) is reported by `MISPLACED_GLOBAL_OPTION` instead: its scope, not the space, is the mismatch. Kerning written at word or part scope (`[relative-kerning=3]|TSP`) is reported by `MISPLACED_KERNING_OPTION` for the same reason. The space still keeps its identity either way. For a positionable or styleable blank, use `ZSA` instead: it is inkless content, so it keeps its coordinate and options, and takes kerning like a character.

### `MISPLACED_INDICATOR_PART`

An indicator part written before a character's base content. A character is written as its base parts followed by its indicators (`BASE;INDICATOR`); an indicator anywhere else has no meaning in Bliss, so it is dropped and the rest of the character renders.

```
B86;B291               →  renders B291, indicator dropped
B291;B86;C8            →  renders B291;C8, indicator dropped
```

Write the indicators last instead: `B291;C8;B86`. Two things never trigger this warning: content you explicitly position (`B86;SDOT:3,4` is hand-placed artwork and is kept as written), and an unknown code after the indicator (it may later resolve to an indicator, so the sequence is kept).

Any axis you write counts as positioning it, including a zero, so `B86;SDOT:0,0` and `B86;SDOT:0` are kept as written too. Content that sets no axis at all is not hand-placed, so `B86;C8` and `B86;C8:,` still report.

### `MISPLACED_SPACE`

A space (`TSP`, `QSP`, or the default space `SP` that `//` expands to) written as a `;`-part. A space separates words; it is not a shape a character can be composed from, so the space part is dropped (along with any coordinate or option on it) and the rest of the character renders.

```
B313;QSP               →  renders B313, space part dropped
B313;SP                →  renders B313, space part dropped
B313;[color=red]>QSP   →  renders B313, space part and option dropped
```

Write the space between words instead (`B313//B431`, or `B313/QSP/B431` for an explicit quarter-space). For a positionable blank inside a character, use `ZSA`: it is inkless content, so `B313;ZSA:10,0` keeps its part and position. One thing never triggers this warning: a space beside only unknown codes (`TSP;ZZ9`) is kept, because the character's content is uncertain until those codes resolve. If a mutation strips a character down to a lone `SP`, it drops to an empty character for the same reason.

### `MISPLACED_CAPTION`

A [caption](/handbook/writing/captions), or an option that places or styles one, where no caption can be drawn. A caption belongs to a word, or to the whole picture. One written on a character or a part, or on a word that holds no character, is **kept**: it is saved as written, draws nothing, and is reported each time it is read. A caption written on a space (`TSP{hi}`) is not: a space takes no option, so it is dropped and reported with [`MISPLACED_SPACE_DECORATION`](#misplaced-space-decoration). The same goes for the five options that place and style a caption (`caption-position`, `caption-offset`, `caption-fallback`, `caption-size`, `caption-color`) on a character or a part, and for `caption-span` in the global bracket, since it counts words from the word its caption is written on.

```
B313{a}/B291                  →  saved as [caption=a]B313/B291, no caption drawn
[caption=a]B313               →  kept on the character, no caption drawn
B313;[caption=a]>B81          →  kept on the part, no caption drawn
B313//{hi}                    →  kept on a word that holds no character, nothing drawn
[caption-size=4]B313          →  kept on the character, not acted on
[caption-span=2]||B313//B291  →  kept in the global bracket, not acted on
```

A `{...}` block on a code handed to `addGlyph()`, `addPart()` or a `replace` call is kept on that character or part in the same way. The `source` of a kept caption is the option it is stored as (`caption=a`, `caption-span=2`).

One case is left out instead: a block written where a character belongs, with no character written there. Its `source` is the block as written (`{hi}`):

```
{hi}/B313                     →  renders B313, the block is left out
B313/{hi}                     →  renders B313, the block is left out
```

## Duplicates

### `MULTIPLE_HEAD_MARKERS`

More than one `^` in the same word. The first marked glyph wins; the rest are dropped.

```
B313^/B1103^           →  head is B313
```

### `MULTIPLE_OPTION_BRACKETS`

More than one option bracket at the same scope. Only the first bracket applies; the content still renders. This holds at every scope: global `||`, word `|`, character, and part `>`.

```
[grid][grid-color=red]||B313    →  grid renders, but not in red
[color=red][fill=green]B313     →  red, not green
[color=red]>[fill=green]>B313   →  red, not green
```

Combine the options in one bracket instead: `[grid;grid-color=red]||B313`. At character and part scope one warning is emitted per ignored bracket, naming it; at global and word scope a single warning names the whole run.

Brackets at *different* scopes are not duplicates and are valid: a character bracket followed by a part bracket (`[char][part]>CODE`) applies both, warning-free, as does `[global]||[word]|CODE`. The `>` is what marks the part scope, so it is what tells the two cases apart.

### `MULTIPLE_OPTION_SPELLINGS`

One option written twice in one bracket or one options object, under two spellings of the same name. **The last one you wrote is the one that applies; the other is named.** Spelling carries no meaning, so it cannot decide which value wins: position is all that is left.

```
[marginTop=3;margin-top=4]||B291    →  margin-top is 4; "marginTop=3" is named
[margin-top=4;marginTop=3]||B291    →  margin-top is 3; "margin-top=4" is named
[view-box=…;viewBox=…]||B291        →  the same rule for a name SVG owns
[margin-top=3;margin-top=3]||B291   →  silent: one spelling written twice is a plain duplicate
```

It reports more-than-one rather than value-lost, so writing the same value twice still raises it.

One pair is an option and its older name rather than two spellings of one name: `letter-space` and `external-glyph-space`. There `letter-space` wins in either order, and the older name is the one named:

```
[external-glyph-space=1;letter-space=0.5]||!Karl!   →  letter-space is 0.5; "external-glyph-space=1" is named
[letter-space=0.5;external-glyph-space=1]||!Karl!   →  the same
```

The same rule applies to an options object, where it matters most, because there is nothing in the source to show you that two keys met:

```js
new BlissSVGBuilder('B291', { marginTop: 3, 'margin-top': 4 })   // margin-top is 4
new BlissSVGBuilder('B291', { ...defaults, marginTop: 3 })       // your override wins
```

The second line is why the last-written rule is the one that fits: spreading defaults and then overriding one of them is the ordinary way to build an options object, and an override has to beat the default it replaces however either of them was spelled.

### `MULTIPLE_POSITION_VALUES`

One element positioned twice. A part option (`[x=N;y=M]>`) and the coordinate suffix (`CODE:x,y`) both place the part inside its character, so they are two spellings of one value. The option wins, and the value it overrides is named:

```
[x=5;y=10]>B291:3,7    →  the part sits at 5,10; ":3,7" is ignored
[x=5]>B291:3,7         →  the part sits at 5,7;  ":3" is ignored
[x=3;y=7]>B291:3,7     →  no warning: the two spellings agree
```

In written text a part is the only place this can happen, since `CODE:x,y` is the only other spelling there is. Object input can carry both channels at any level (an `x` beside an `options.x` on the same node), so the message names the level: "A part / character / word / composition takes one position".

Setting a position through the API replaces the one the element carries rather than competing with it, so `glyph.setOptions({ x: 7 })` on a character already carrying `[x=5]` is silent.

A character-scope `[x=N]` is not a duplicate of a part coordinate. It is a different level (leading blank on the character, see [Positioning](/handbook/appearance/positioning)) and composes with the part's own position, so `[x=2]B291:3,0` puts ink at 5 with nothing reported.

### `MULTIPLE_KERNING_VALUES`

One character kerned more than once. `RK:`/`AK:` and the `[relative-kerning=N]` / `[absolute-kerning=N]` options are spellings of a single value, so one of them survives: an option beats a marker, and among equals the last one written wins. Every value that loses is named:

```
B99/AK:4/RK:3/B291                    →  kerns by RK:3; "AK:4" is ignored
B99/RK:3/AK:4/B291                    →  kerns by AK:4; "RK:3" is ignored
B99/RK:3/[absolute-kerning=4]B291     →  kerns by the option; "RK:3" is ignored
```

A definition cannot supply a kerning value of its own: `define()` refuses one in `defaultOptions` and in the bracket that starts a one-character `codeString`, since the gap before a character belongs to one use of it. So every value this names was written on the character.

### `MULTIPLE_GEOMETRY_VALUES`

The `viewBox` written directly at global scope while `margin`, `crop`, `min-width` or `center` is also set. Those options exist to compute the viewBox, so a written one replaces what they produced, and each option it displaced is named:

```
[margin=2;viewBox="0 0 10 10"]||B291  →  uses the written viewBox; "margin" is named
[viewBox="0 0 10 10"]||B291           →  silent: nothing was displaced
[margin=2]||B291                      →  silent: nothing was overridden
```

Remove the `viewBox` to size the picture with the options, or remove the options to size it by hand.

### `MULTIPLE_ATTRIBUTE_VALUES`

Two keys setting one attribute on one element, where only one value can be written. The key that names its target wins, because the other one has to be resolved to a target first, and the key that lost is named:

```
[grid;grid-color=red;grid-line--stroke=blue]||B291    →  blue lines; "grid-color" is named
[background=beige;background-zone--fill=blue]||B291   →  a blue background; "background" is named
[color=red;content--stroke=blue]||B291                →  a blue stroke; "color" is named
[role=img;root--role=none]||B291                      →  role="none"; "role" is named
[element-background--fill=red;background=yellow]B291   →  a red box; "background" is named
```

One pairing is deliberately outside this: an option whose job is to COMPUTE something, beside a raw key naming one of the attributes it computed. `[svg-height=99;root--height=50]||` writes your 50 and says nothing, even though the width beside it was worked out for 99. Overriding a computed value by hand is you taking the result off the library, so nothing is inferred on your behalf and nothing is reported; the picture is yours to keep consistent. `viewBox` is the exception to the exception, because there the options exist only to produce it, and writing one raises [`MULTIPLE_GEOMETRY_VALUES`](#multiple-geometry-values).

It reports more-than-one rather than value-lost, so two keys carrying the same value still raise it. Two keys of the same kind are not a collision, and stay as silent as they have always been: `[color=red;stroke=blue]||` writes blue, in either written order, because the raw attribute name beats the friendlier alias, and says nothing about it.

The warning follows the drawing, and how closely depends on the layer. For the **background** it follows the individual rect, because which rects are painted is settled before anything is drawn: `[background=beige;background-zone--top--fill=blue]||B291` paints one rect covering the picture and no zones, so nothing collides and the beige is undisturbed. For the **grid** it follows the layer switch, so `[grid-color=red;grid-line--stroke=blue]||B291` without `grid` says nothing, while a line that a crop removed is still named: `[grid;crop-bottom=5;grid-earth-color=red;grid-line--earth--stroke=blue]||B291` names `grid-line--earth` although the crop left no earth line to paint. That is deliberate. Which lines a crop leaves is known only at render, and a warning about a written option is more useful than a warning that goes quiet whenever the picture is cropped.

### `MULTIPLE_CAPTIONS`

One place given more than one [caption](/handbook/writing/captions). A word, or the whole picture, takes one: a caption written as an option beats a `{...}` block (a blank option too: `[caption=]|B313{b}` draws no caption and reports `{b}`), and the first block written wins. A block that loses is left out of both saves, and its `source` is the block as written:

```
B313{a}{b}             →  caption a; "{b}" is left out
[caption=a]|B313{b}    →  caption a, saved as B313{a}; "{b}" is left out
```

It is also reported for a counted caption that reaches a word with a caption of its own. Both are kept as written, and the counted one, named in `source` as `caption=a`, is not drawn, since one word takes one caption:

```
[caption-span=2]|B313{a}//B291{b}   →  b is drawn under B291, a is not drawn
```

And it is reported where a program puts two captions on one word: `mergeWithNext()` keeps the first word's caption and reports the second's (`B313{a}//B431{b}` merged gives `B313/B431{a}`), and where a program or JSON puts a captioned word right after another captioned word with no space between them, a save writes the two as one word, so it leaves out the later caption and reports it. In object input, a word's `text` field beside its `options.caption` is reported too: `options.caption` is the caption, and `source` names the field (`groups[0].text`).

### `DUPLICATE_KEY`

Two elements carry the same user-assigned `key` (for example in object input passed to the constructor). Keys identify elements for `getElementByKey()`, so they must be unique. Auto-generated keys never collide.

## Unknown References

### `UNKNOWN_CODE`

A code that is not a built-in and not defined. The affected character fails to render (or shows a placeholder with the `error-placeholder` option), but a well-formed unknown code is **kept** in serialized output so the data stays visible:

```
B291;ZZ9               →  warns, toString() still returns 'B291;ZZ9'
```

A token that is not even a valid code shape (for example `!B81`) cannot be represented. It is malformed syntax rather than content, so the **whole character** is dropped from render and from both `toString()` and `toJSON()`, also with `UNKNOWN_CODE`. (Only the *bad* part is not dropped in isolation: keeping the rest, `B291;!B81` -> `B291`, could silently form a different valid character.)

An [inline text](/handbook/writing/inline-text) is read only where a character starts or, for a text of one letter, after `;`, and only with its closing `!`. Right after `;;` a `!` belongs to the `;;!` form of a word-level indicator and opens no text: `B313;;!a!` keeps `B313;;!` and reports `a!` as an unknown indicator. Anywhere else a `!` token is one of these, and its whole character is dropped the same way:

```
!Karl                  →  no closing "!": warns, the character is dropped
B313^!a!               →  a text after "^": warns, the character is dropped
```

### `UNKNOWN_LAYER`

A global option written in `<target>--<attribute>` form that does not resolve to a target and an attribute. This code's name is older than the vocabulary, exactly as [`MISPLACED_LAYER_OPTION`](#misplaced-layer-option)'s is: what it calls a layer is what the handbook calls a target, and they are the same thing. A target is a class the library writes with the `bliss-` prefix removed, and the attribute is what follows the **last** `--`; the three ways a key can miss share one code, and each message says which one it is:

```
[foo--x=1]||B291       →  warns: names no target the library knows
[--x=1]||B291          →  warns: no target name before the "--"
[content--=red]||B291  →  warns: names the content target but no attribute
```

Every message but the last one lists the whole vocabulary, so you never have to look it up: `root`, `background`, `background-zone`, `background-zone--top`, `background-zone--mid`, `background-zone--bottom`, `grid`, `grid-line`, `grid-line--minor`, `grid-line--medium`, `grid-line--major`, `grid-line--sky`, `grid-line--earth`, `content`, `element-background`, `element-background--box` and `element-background--ink`.

Splitting at the last `--` is what lets a target carry one of its own, so `grid-line--sky--stroke-dasharray` resolves to the sky line and `stroke-dasharray`. The cost is that an attribute name with a `--` inside it cannot be reached behind a prefix: `content--data--foo` reads as a target called `content--data`, which nothing carries, and is reported here.

The test is a target this library **knows**, not one it happens to be drawing. `[grid--opacity=0.3]||` with the grid switched off is silent and emits nothing, exactly as the named `[grid-color=red]` is silent there, and a sub-element that this render leaves out is silent for the same reason.

Like `UNKNOWN_CODE`, the key is **kept** in serialized output: `foo` may be a target this library emits later, and dropping the key would lose what you wrote. To put the attribute on the symbol, write it without a prefix (an attribute that describes the image, such as `aria-label`, then goes on the root `<svg>`, and the message says which). A value from JavaScript with no text form (`{ 'foo--x': null }`) is reported the same way but not kept, since it has nothing to save.

Written below global scope (`[foo--x=1]B291`), the key is reported with this code too, but dropped rather than kept, because a prefixed key cannot act there unless it names `element-background` (see [`MISPLACED_LAYER_OPTION`](#misplaced-layer-option)). The message then says that the attribute without a prefix goes on the element you wrote it on, not on the symbol. A key that names `element-background` but no attribute, `[element-background--=x]B291`, is reported and kept, as at global scope.

## Missing Resources

### `MISSING_LETTER_SHAPES`

A letter in a text that nothing could draw: it has no built-in letter shape, no text drawer drew it, and no device font did (the device's own font draws only in a browser page). The text is kept as written, each such letter is drawn as an empty box, and the warning is given once for each [caption](/handbook/writing/captions) and once for the letters of an [inline text](/handbook/writing/inline-text) that follow each other in a word, however they were written, naming each such letter once. Its `source` is the text in the text spelling, or the caption as the option it is stored as:

```
!Γεια!      →  four boxes; source "!Γεια!"
Xλ          →  one box; source "!λ!" (the older X spelling is read as the text)
B313{Γ}     →  one box in the caption; source "caption=Γ"
```

The message says which letters and where they stand: `No letter shape for "Γ", "ε", "ι", "α" in an inline text: each is drawn as an empty box.` In a browser page the same inputs are drawn in the device's font with no warning, and a [text drawer](/reference/api-documentation#settextdrawer-drawer) draws them anywhere. See [How Text Is Drawn](/handbook/writing/text-drawing).

## Refused Because the Name Is the Library's

### `RESERVED_ATTRIBUTE_NAME`

An option naming one of the two attributes the library owns: `xmlns` and `data-generator`. The written value is dropped and the library's own is kept.

```
[xmlns=http://example.com]||B291          →  warns, the SVG namespace is kept
[data-generator=me]||B291                 →  warns, the library's stamp is kept
[content--xmlns=http://example.com]||B291 →  warns: xmlns is refused behind a prefix too
[xmlns=http://example.com]B291            →  warns: and on a single character too
```

The two are guarded at different reaches, because they are refused for different reasons.

`xmlns` has exactly one legal value, and it is refused **wherever you write it**: on the root, behind any target prefix, and at word, character or part scope. A second namespace declaration moves that element and everything under it out of SVG, so browsers will not render it and this library's own `svgElement` cannot parse it, and that is true at any depth. A bad value is one thing; a document that is no longer SVG is something else.

`data-generator` is refused **on the root only**, and that includes the `root--data-generator` spelling: naming the root deliberately does not get around it. It records what produced the file, and a stamp anyone can overwrite tells a reader nothing. Anywhere below the root the same name collides with nothing, so `[content--data-generator=me]||` and `[data-generator=me]B291` are ordinary data attributes and are emitted. To record your own pipeline on the root, add a `data-` attribute of your own.

Every other root attribute is yours, including `width`, `height` and `viewBox`, which replace the computed values when you write them.

## Dropped Content

### `DROPPED_WORD_INDICATOR`

An operation had to discard a word-level indicator overlay. It fires when `mergeWithNext()` absorbs a word that carries a `;;` overlay (the merged word keeps only the first word's overlay, so the absorbed word's is dropped even when the first word has none); when a word's `splitAt()`, or a space put inside the word (with `insertGlyph()`, by replacing a character with a space, or in object input), cuts it at or before the character the overlay is drawn on (kept, it would jump to another character); and when a structural mutation, or object input, leaves an overlay on a word that consists only of spaces (a space cannot carry a word indicator, so the overlay is dropped instead of being stored and silently eaten by the `//` serialization).

```js
const builder = new BlissSVGBuilder('B313;;B81//B431;;B86');
builder.group(0).mergeWithNext();
builder.toString(); // 'B313/B431;;B81' — the ;;B86 overlay was dropped, with a warning

const split = new BlissSVGBuilder('B313/B1103^;;B86');
split.group(0).splitAt(1);
split.toString(); // 'B313//B1103': ;;B86 was drawn on B1103, so it was dropped, with a warning

const spaced = new BlissSVGBuilder('B313;;B81');
spaced.group(0).replaceGlyph(0, 'TSP');
spaced.toString(); // '//' — the word became a space; ;;B81 was dropped, with a warning
```

## Unsupported Features

### `UNSUPPORTED_TEXT_BLOCKS`

Nothing reports this code any more. It was given for a `{...}` block before captions were drawn; such a block is now a drawn [caption](/handbook/writing/captions). It stays in the vocabulary, and in the `WarningCode` type, for programs that name it.

### `UNSUPPORTED_LINE_BREAK`

A line break in a [caption](/handbook/writing/captions) or an [inline text](/handbook/writing/inline-text). Text is drawn on one line, so the break is drawn as a space, and it is kept as written in both saves. A line break is any of these seven characters: line feed, vertical tab, form feed, carriage return, next line (U+0085), line separator (U+2028) and paragraph separator (U+2029). The `source` is the inline text as written, or the caption as the option it is stored as:

```js
new BlissSVGBuilder('B313{a\nb}').warnings[0].source;  // 'caption=a\nb'
new BlissSVGBuilder('!a\nb!').warnings[0].source;      // '!a\nb!'
```

A tab or a no-break space in an inline text is drawn as a space too, and is not reported.

## Ambiguous Input

### `AMBIGUOUS_OPTION_VALUE`

An [option value](/handbook/syntax-options/options-system#option-values) that is read as one value and holds what looks like the start of another. Nothing is refused or changed; the report says what was read, and its `source` is the option as written. There are two shapes.

A quoted value that holds a `;` and behind it the start of another option (a name and `=`). Two options of one bracket read like that when the first value starts with a quote mark and the second ends with the same mark: the marks wrap both.

```
[caption='tis;svg-title=the dogs']||B313
→  one option, the caption  tis;svg-title=the dogs
```

If two options were meant, wrap the first value, as the message spells out: `[caption="'tis";svg-title=the dogs']||B313`.

A value that holds a `]` and behind it the start of another bracket (`[`, a name, `=`). Two brackets read like that when the first value holds a `[` on its own and the second a `]` on its own: the two close each other, and everything between them is one value.

```
[caption=:[]|B313//[caption=:]]|B291
→  one word, B291, with the caption  :[]|B313//[caption=:]
```

If two brackets were meant, write each bracket on its own by its spelling, as the message spells out: `[caption=":\u005B"]|B313//[caption=":\u005D"]|B291`.

A value that is meant to hold such text is reported as well, since the characters are the same. It is read and saved as one value, so the warning needs no action there.

## No-op Mutations

### `NOOP_INDICATOR_MUTATION`

An `applyIndicators()` / `clearIndicators()` call that could not change anything: a clear with nothing to remove (a glyph with no indicators, or a group with no `;;` overlay), a target that cannot carry an indicator (a space glyph; a space word given a word-level indicator), or a glyph whose parts are not a valid indicator pattern. The warning replaces a silent no-op.

```js
new BlissSVGBuilder('B313').glyph(0).clearIndicators();
// nothing to clear → warning, no change

new BlissSVGBuilder('B313/B1103').group(0).clearIndicators();
// no ;; overlay to remove → warning, no change
```

Invalid *codes* passed to `applyIndicators()` are a different case: each one warns individually (`NON_INDICATOR_AS_CHARACTER_INDICATOR` / `UNKNOWN_CODE`, below), and a call whose codes are all invalid is refused without touching the element (one exception: on a group handle, `{ stripSemantic: true }` is itself valid overlay content, so that call still stores the `;;!` strip overlay — matching the DSL `WORD;;!ZZ9`, where the bad code drops and the `!` stays). An *empty* apply (`applyIndicators('')`) is not a no-op case either: it is the deliberate empty indicator set and stays silent on any target that can carry indicators — a space target still warns the structural no-op above.

## Refused by a Safety Gate

### `UNSAFE_ATTRIBUTE_NAME`

An attribute name that can never be emitted: an `on*` event handler, or a name containing anything outside letters, digits and dashes. Such a name is skipped at render wherever it appears, so nothing can execute; this warning exists because the skip used to be silent, leaving an author with a key they had every reason to think was working.

It is reported at every scope, and for a prefixed key the name after the last `--` is what is judged:

```
[onclick=alert(1)]||B291         →  warns, nothing emitted
[onclick=alert(1)]|B291          →  same at word scope
[onclick=alert(1)]B291           →  same at character scope
[onclick=alert(1)]>B291          →  same at part scope
[content--onclick=alert(1)]||    →  same, judged on "onclick"
[__proto__=x]||B291              →  warns: the name must start with a letter
```

A name holding a colon, a dot or a space is refused whole, under the name you wrote, and two of them also get a pointer to the spelling that works:

```
[foo.bar=1]||B291                     →  warns about "foo.bar", nothing emitted
[xlink:href=https://example.com]B291  →  warns, and points to "href"
[RK:5]B291                            →  warns, and points to B291/RK:5/B313
```

```js
builder.part(0).setTransientOptions({ 'on-click': 'x' });
// warns, and nothing is emitted; other keys in the same call are kept
```

Other options in the same bracket are kept, and the refused key **survives `toString()`**, so it re-warns when the composition is read back rather than disappearing from stored data without trace. A prefixed key written below global scope (`[content--onclick=x]B291`) is dropped instead, though still reported with this code, since it could not act there whatever its name; an `element-background--` key is kept there, as at global scope (see [`MISPLACED_LAYER_OPTION`](#misplaced-layer-option)). And a value from JavaScript with no text form (`{ onclick: null }`) has nothing to save, so it is not stored at all.

## Misplaced Channel

### `MISPLACED_TRANSIENT_OPTION`

An option key set through [`setTransientOptions`](/reference/api-documentation#transient-options) that the library reads while *building* the composition rather than while *drawing* it, so a transient spelling could never reach the picture: `x`, `y`, `relativeKerning` and `absoluteKerning` (in either spelling), and `key`. The key is dropped and reported rather than left looking as though it worked. Set it with `setOptions` instead.

```js
builder.part(1).setTransientOptions({ x: 5 });
// warns; the part does not move. Use setOptions({ x: 5 }).
```

A transient option written on a space is a different case and reports `MISPLACED_SPACE_DECORATION`, exactly as a normal option on a space already does.

### `MISPLACED_OPTION_SPELLING`

One of two internal names written where an option goes: `autoVertical`, the library's own name for `crop=auto-vertical`, and `cropCompact`, its name for `crop=compact`. Neither is a *spelling* of an option name, so there is nothing to resolve either one to. Written as an option, in a bracket or in JavaScript alike, the key lands among your own [pass-through attributes](/handbook/syntax-options/svg-pass-through), is emitted exactly as typed and sets nothing, and the warning names the option that works.

```
[autoVertical]||B291    →  warns; write [crop=auto-vertical]
[cropCompact]||B291     →  warns; write [crop=compact]
```

```js
new BlissSVGBuilder('B291', { autoVertical: true });   // warns; write { crop: 'auto-vertical' }
```

A curated option written in its camelCase spelling is **not** this warning. Every input resolves the name, so `[marginTop=3]`, `new BlissSVGBuilder('B291', { marginTop: 3 })` and `new BlissSVGBuilder({ options: { marginTop: 3 }, groups: [/* … */] })` all set the margin and say nothing. Writing the same name twice under two spellings is [`MULTIPLE_OPTION_SPELLINGS`](#multiple-option-spellings).

The key is kept rather than dropped, so it round-trips through `toString()` and reports again on a reparse. It is reported once per place it was written, at every level, since each is a separate key that does nothing. A value from JavaScript with no text form (`{ autoVertical: null }`) gets [`INVALID_OPTION_VALUE`](#invalid-option-value) instead, as under any name of your own, and nothing is emitted or kept.

An attribute name SVG or ARIA owns follows the same principle: casing and hyphenation carry no meaning in one of those, so `view-box`, `viewbox` and `viewBox` all reach `viewBox`, and the owner's spelling is what comes back. A name nobody owns is yours and is emitted exactly as you typed it.

## Illegal Operands

### `WORD_AS_PART`

A `;`-part references a code that expands to a whole word. A part must be a single drawable unit, so the affected character fails to render. The reference is kept in serialized output.

```
B291;MYWORD            →  warns, the character fails to render
```

An [inline text](/handbook/writing/inline-text) of several letters is a word too, one character for each letter, so it cannot be a part and cannot take one. A text of one letter can do both:

```
B291;!Karl!            →  warns, the character fails to render
!Karl!;B81             →  warns, the character fails to render
B291;!a!               →  draws: one letter as a part
!a!;B81                →  draws: one letter with an indicator
```

### `COMPOSITE_AS_PART`

A `;`-part references a plain (typeless) defined code that expands to several parts. Same handling as `WORD_AS_PART`. A code defined as a **glyph** or **shape** is one atomic part and is valid in a `;`-slot even when its definition composes several parts; only the bare alias has no single-part identity to compose.

### `NON_INDICATOR_AS_WORD_INDICATOR`

A word-level indicator slot (`;;` in the DSL, or `group.applyIndicators()`) received a recognized code that is not an indicator. The code is dropped; the word renders without it.

```
B313/B1103;;B291       →  B291 is a base character, not an indicator → dropped
```

```js
builder.group(0).applyIndicators('B291'); // same rule on the API
```

An *unrecognized* code in the same slot warns `UNKNOWN_CODE` instead.

A custom code counts as an indicator when it resolves to one through single-code aliases: after `define({ MYIND: { codeString: 'B81' } })`, `WORD;;MYIND` applies like `WORD;;B81`. An alias to a multi-code composition does not resolve this way and still warns (define it as a `type: 'glyph'` flagged `isIndicator: true` instead).

### `NON_INDICATOR_AS_CHARACTER_INDICATOR`

The same rule one level down: a glyph-level `applyIndicators()` call received a recognized code that is not an indicator. Each such code warns and cannot be applied.

```js
new BlissSVGBuilder('B431;B81').glyph(0).applyIndicators('C8');
// C8 is a shape, not an indicator → warned, not applied
```

A mixed call applies its valid subset (replacing the existing grammatical indicators) and warns per rejected code. A call whose codes are *all* invalid is refused: the glyph keeps its existing indicators unchanged. An unknown code in the same call warns `UNKNOWN_CODE`.
