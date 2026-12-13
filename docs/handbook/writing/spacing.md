# Spacing

Control distances between characters and words, and fine-tune specific gaps with kerning.

## Character Spacing

Characters within a word are separated by `char-space`, which defaults to **2 grid units**:

<Demo code="[grid]||B392/B666" title="Default character spacing (2 units)" />

<Demo code="[grid;crop=7;margin=0.25]||B392/B666" after="[color=red;stroke-width=0.05;crop=6;margin=0.25]||[stroke-width=0.16]>B392;VL2:8,10;HL2:8,10;DL.5S:8,10;DL.5N:8,9.5;DL.5N:9.5,10;DL.5S:9.5,9.5/AK:0/[stroke-width=0.16]>B666;VL2:0,10" fullHeight title="char-space annotated: 2 units between endline and startline" annotations='[{"x":8.9,"y":9,"text":"space=2","style":{"fontSize":"0.8","fill":"#c00","textAnchor":"middle"}}]' />

Spacing is measured between stroke centers, not between ink edges. This means changing `stroke-width` affects how spacious or tight characters appear without changing the actual spacing. Thicker strokes may benefit from a wider `char-space`:

<Demo code="[grid;stroke-width=1]||B392/B666" title="Thicker strokes, default spacing looks tight" />

<Demo code="[grid;stroke-width=1;char-space=2.5]||B392/B666" title="Compensating with char-space=2.5" />

| Option | Default | Range |
|--------|---------|-------|
| `char-space` | `2` grid units | 0 or more |

## Word Spacing

The visible gap between words is **8 grid units** by default, but it is made up of two parts: a **2-unit advance width** that naturally follows every character (the same as `char-space`), plus **6 units of actual word spacing**:

<Demo code="[grid]||B392/B666//B431//B4" title="Default word gap (8 units: 2 advance + 6 spacing)" />

The `word-space` option controls the full gap. Each extra <code>/</code> (`///`, `////`) adds **6 units** (the gap minus the advance width that is already there):

<Demo code="[grid]||B392/B666///B431//B4" title="/// adds 6 more before the second word" />

A space at the start or the end of a composition counts in full: the picture ends where a next word would start, so with `margin=0` two pictures placed side by side line up as one sentence would. To trim the picture to the ink instead, use `crop=auto`:

<Demo code="[grid]||B392/B666//" title="A space at the end keeps its full gap" />

<Demo code="[grid;crop=auto]||B392/B666//" title="crop=auto trims to the ink" />

Like `char-space`, `word-space` may benefit from adjustment when using a thicker `stroke-width`.

| Option | Default | Range |
|--------|---------|-------|
| `word-space` | `8` grid units | 0 or more |

## Automatic Spacing Adjustments

Some characters have built-in spacing adjustments. Punctuation marks like period (`B4`) and comma (`B5`) are placed with half the normal word spacing before them, so they sit closer to the preceding word:

<Demo code="[grid]||B392/B666//B431//B4" title="Period with half word-space before it" />

Digits also have default kerning that reduces the space between them by 1 unit, so sequences of digits appear grouped:

<Demo code="[grid]||B452/B10/B11" title="December: Digits with automatic kerning" />

These adjustments happen automatically and respond to changes in `word-space` and `char-space`.

## Letter Spacing

The letters of a text ([Inline Text](/handbook/writing/inline-text)) stand at the spacing of their font: every letter has the room the font gives it, and a pair the font kerns, such as `AV`, stands closer.

<Demo code="B313/!Karl!/B291" title="The font's own spacing" />

`letter-space` changes every letter gap by the number you write: wider with a positive number, narrower with a negative one. `default` and `0` both mean the font's own spacing:

<Demo code="[letter-space=0.5]||B313/!Karl!/B291" title="letter-space=0.5: every letter gap 0.5 wider" />

<Demo code="[letter-space=-0.2]||B313/!Karl!/B291" title="letter-space=-0.2: every letter gap 0.2 narrower" />

Unlike `char-space`, the number is a change and not the gap itself, because a letter gap depends on the font and on the two letters.

| Option | Default | Range |
|--------|---------|-------|
| `letter-space` | `default` | `default`, or any number |

`letter-space` is set for the whole picture. It acts on the built-in letters, on a text the device's font draws in a browser, and on a text drawn letter by letter. A text your app's [text drawer](/handbook/writing/text-drawing#step-2-a-text-drawer) draws, a [caption](/handbook/writing/captions) and a text read right to left (Arabic, Hebrew) keep the spacing of their font.

Between a letter and a Bliss character stands the character gap, `char-space`, as between two Bliss characters.

### The older name

`external-glyph-space` is the older name of this option and is still read. Its number was the gap between two letter boxes, which is `letter-space` plus 0.764, so `external-glyph-space=1` keeps its spacing and is saved as `letter-space=0.2359550561797753`. It takes a number of 0 or more. Where both names are written, `letter-space` wins and the older one is reported with [`MULTIPLE_OPTION_SPELLINGS`](/reference/warning-codes#multiple-option-spellings).

## Kerning

For precise control between specific characters, use kerning codes. Unlike `char-space` which affects all characters uniformly, kerning adjusts the space before a specific character:

Bliss characters don't have automatic kerning yet, but this is planned for a future version. For now, use <code>RK</code> or <code>AK</code> manually to adjust spacing between specific characters. The letters of a text do have kerning, from their font: see [Letter Spacing](#letter-spacing).

### Relative Kerning (RK)

`RK` adjusts spacing relative to what it would otherwise be:

<Demo code="B106/B313" title="Default spacing" />

<Demo code="B106/RK:-1/B313" title="Tighter: RK:-1" />

How `RK` works:
- `RK:0` - No change from default
- Positive values increase spacing by that amount
- Negative values decrease spacing by that amount

If characters would normally be 2 units apart, `RK:-1` makes them 1 unit (2 - 1).

### Absolute Kerning (AK)

`AK` sets exact spacing in grid units, ignoring all other spacing settings:

<Demo code="B313/AK:0/B1103" title="No gap: AK:0" />

<Demo code="B313/AK:2/B1103" title="2 units: AK:2" />

How `AK` works:
- `AK:0` - Characters touch (no space)
- `AK:2` - Standard-ish spacing
- Any value sets the exact distance regardless of other settings

### Kerning as an Option

`RK:` and `AK:` are the short spellings. The same two values are also plain options, which is what you need when the value comes from a program rather than from written text:

```
B106/[relative-kerning=-1]B313      (same as B106/RK:-1/B313)
B313/[absolute-kerning=0]B1103      (same as B313/AK:0/B1103)
```

```js
builder.glyph(1).setOptions({ relativeKerning: -1 });
```

All three spellings draw the same picture, and the output settles on the short one: `[relative-kerning=-1]` comes back from `toString()` as `RK:-1`.

Kerning is the gap before a **character**, so the option belongs on one. Written at part, word or global scope it is dropped with a [`MISPLACED_KERNING_OPTION`](/reference/warning-codes) warning and the content renders unchanged.

### Mixing Kerning Types

Combine different kerning approaches in one composition:

<Demo code="B291/RK:-2/B291/AK:6/B291" title="RK:-2 then AK:6" />

Kerning codes affect the space **before** the next character, not after the previous one.

So the next element has to be a character. A space takes no kerning: a marker before one (`B313/AK:10//B291`) or a kerning option written on one (`B313/[relative-kerning=3]QSP`) is dropped with a [`MISPLACED_SPACE_DECORATION`](/reference/warning-codes#misplaced-space-decoration) warning, and the picture is drawn as if it had never been written. The gap between words is set by `word-space`. A marker at the very end, with no character after it (`B313/AK:10`), has no gap to set either, and is dropped with a [`MISPLACED_KERNING_OPTION`](/reference/warning-codes#misplaced-kerning-option) warning.

A character takes **one** kerning value, however you write it. Set it more than once and the last value written wins, with an option beating an `RK:`/`AK:` marker; each value that loses is reported with a [`MULTIPLE_KERNING_VALUES`](/reference/warning-codes) warning rather than disappearing. So `B99/AK:4/RK:3/B291` kerns by `RK:3` and says that `AK:4` was ignored. A bracket on its own between two slashes (`B99/[absolute-kerning=4]/RK:3/B291`) is not an option on `B291`: it is an empty character, a slot, holding kerning of its own, and the two values add up (a gap of 4 + 3) with no warning.

Note: When automatic kerning is added in a future version, existing `RK` adjustments will adapt naturally since they are relative to whatever the base spacing is. `AK` values will remain unchanged since they set absolute distances.

## Options Reference

| Option | Default | Range | Description |
|--------|---------|-------|-------------|
| `word-space` | `8` grid units | 0 or more | Space between words (`//`) |
| `char-space` | `2` grid units | 0 or more | Space between characters (`/`) |
| `letter-space` | `default` | `default`, or any number | How much wider than their font's own spacing the letters of a text stand |

`word-space` and `char-space` draw the value you write, at any spacing from 0 up. A spacing nothing can draw is refused instead: a negative one or an infinity reports [`OUT_OF_RANGE_OPTION_VALUE`](/reference/warning-codes#out-of-range-option-value), and a value that is not a number, including the key written with no value, reports [`INVALID_OPTION_VALUE`](/reference/warning-codes#invalid-option-value). `letter-space` takes a negative number too; an infinity, and a value that is neither a number nor `default`, are refused the same two ways. Nothing is written in place of a refused value, so the spacing keeps its default. A `null` or `undefined` passed in an options object is refused and reported too, and because neither can be written down, it is [left out of the composition](/handbook/syntax-options/options-system#values-from-javascript) rather than saved with it.

| Kerning Code | Syntax | Option spelling | Description |
|--------------|--------|-----------------|-------------|
| `RK` | `RK:value` | `[relative-kerning=value]`, `{ relativeKerning: value }` | Relative adjustment to spacing |
| `AK` | `AK:value` | `[absolute-kerning=value]`, `{ absoluteKerning: value }` | Absolute spacing in grid units |

