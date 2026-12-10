# Bundled fonts (SIL Open Font License 1.1)

| Folder | File | Look | Use for |
|---|---|---|---|
| `fredoka/` | `Fredoka-Bold.woff2` | rounded, friendly | casual, kids, merge, sort, idle |
| `rajdhani/` | `Rajdhani-Bold.woff2` | condensed, squared | HUD numbers, shooters, strategy |
| `lilita-one/` | `LilitaOne-Regular.woff2` | chunky cartoon display | titles, puzzle, party |
| `orbitron/` | `Orbitron-ExtraBold.woff2` | futuristic | sci-fi, racing, timers |

Each folder has its `OFL.txt` (copyright line + licence). Keep it with the font when you copy it into a project
(`assets/raw/`), and name the font in `notes.md`.

- Fredoka and Rajdhani are Latin subsets (Basic Latin, Latin-1, Latin Extended-A, common punctuation).
- Lilita One and Orbitron are shipped as distributed (the Orbitron file is the `@fontsource/orbitron` 5.1.0
  Latin subset). Both declare a **Reserved Font Name**: the OFL does not let a modified version keep that name.
  `prep_assets.py`'s `"fonts"` step subsets the file for the ad, so prefer Fredoka or Rajdhani when in doubt,
  or ask the client which font their game uses.
- No pixel font is bundled. For a pixel-art HUD, use the client's font (with their permission) or an OFL pixel
  face the client approves.

Pick the face closest to the game's HUD type on the frames. Copy it from `$SKILL/assets/fonts/<folder>/` and point the manifest at it:
`{"name": "font", "src": "assets/raw/Fredoka-Bold.woff2", "text": "..."}`.
