# arijit

A little sprite companion for any web page. One line in `<head>`:

```html
<script src="https://cdn.jsdelivr.net/gh/YOUR-USER/arijit@main/arijit.js"></script>
```

Options are `data-*` attributes on that tag (size, speed, follow, perch, interact, persist, selector, atlas, entrance, sound, button, comments).
Per-element: `data-arijit="ignore"`, `data-arijit-perch`, `data-arijit-say="text"`. API: `window.arijit` (say, pose, goTo, sleep, wake, play, emote, remark, hide, show, setSize, destroy ...).

## Sprite sheets (sheets/)
14-15 running, 16-17 dancing, 18 sleeping, 19 thinking + laptop, 20 laptop hops, 21 faces. 10 is kept only for the dog (cut with `python3 tools/segment.py sheets/sheet10.png`).

## Rebuilding
```
for n in 14 15 16 19 20 21; do python3 tools/segment.py sheets/sheet$n.png --gap 3 --min-h 40; done
python3 tools/segment.py sheets/sheet17.png --gap 3 --min-h 40 --shadow 190,195,200
python3 tools/segment.py sheets/sheet18.png --gap 3 --min-h 40 --peel --shadow 190,192,198 --shadow-all
python3 tools/gen_spec.py      # atlas.json (frame names: a=sheet14 ... h=sheet21)
python3 tools/new_anims.py     # src/animations.json
python3 tools/build_atlas.py   # assets/atlas.png (only used frames)
python3 build.py               # arijit.js
```
Engine: `src/template.js`.
