# Adding a field

Each season is one file in `js/fields/`. For a quick start without one, pick **Your own picture** as the field and load a
square picture seen from above, with the audience at the bottom.

1. Copy `js/fields/biobuzz-2026.js` and give it a new `id`, `name` and `season`. Never change the `id` later: saved autos
   refer to it.
2. Add the file next to the other field in `index.html`, `tests/index.html` and `tests/host.js`.
3. Keep `current: true` only in the newest field. New autos start with it.
4. Change the numbers, then run `python3 tests/run.py`. It checks that both alliances get the same field and that the
   start poses follow the start rules.

## Coordinates

Inches from the center of the field, like `Pose2d.fromInches`: **+X** points toward the audience, **+Y** from the red wall
toward the blue wall. Headings are degrees counterclockwise from +X.

Describe the red half only and add `pair: true`. The blue half is made from it, the way `mirror` says:

- `'rotate'`: blue is red turned by 180°
- `'reflect'`: blue is the mirror image of red (Y changes its sign)

## What a field contains

| Entry | Meaning |
|---|---|
| `size`, `autoSeconds` | Length of a side in inches (144), length of AUTO in seconds (30) |
| `walls` | Names shown around the field, for `'+x'`, `'-x'`, `'+y'`, `'-y'` |
| `shapes` | What is drawn |
| `labels` | Text: `{x, y, dir, text, color}`. `dir` is the direction in which the text runs away from its point |
| `obstacles` | What a robot can hit: `{type, name, ...}`. The checks use these, not the drawing |
| `zones` | Areas for the rules: `{type, name, ...}` |
| `starts` | Start poses for red: `{name, wall, along, heading}`. The robot's size sets the distance from `wall` |
| `rules` | Start and crossing rules, each with its number in the manual. Leave out what the season doesn't have, or use `null` for no rules |

Shapes are

- `{type: 'rect', x0, x1, y0, y1}`
- `{type: 'circle', x, y, r}`
- `{type: 'poly', points: [[x, y], ...]}`, with `open: true` for a line

`style` is a class in `css/style.css` (search for `.shape.`), and `color: 'red'` gives it the color of the alliance.
`layer` is `'floor'`, `'object'`, or `'over'` for parts a robot can drive under.

## Rules

```js
rules: {
  sides: { axis: 'y', red: -1 },         // red's side is Y < 0
  ownSide: 'G304.A',                     // start on your own side
  touchWall: 'G304.C',                   // start touching the wall
  startClearOf: [{ obstacle: 'FLOWER', rule: 'G304.D' }, { zone: 'LOADING ZONE', rule: 'G304.E' }],
  startSize: { max: 18, rule: 'G304.F, R102' },
  crossing: { rule: 'G402', text: '...' },   // shown when a path goes to the other side
},
```

Take the numbers from the manual, and check them again when a Team Update changes the field.
