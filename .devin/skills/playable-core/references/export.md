# Exporting one build per network

`scripts/export-playable.mjs` implements this contract:

```bash
node <skill>/scripts/export-playable.mjs dist/index.html --name my-playable --out dist   --networks meta,google,tiktok --orientation both
```

It always writes `dist/preview/index.html`, then one folder per network, and runs
`check-playable.mjs` on every deliverable (skip with `--no-check`). Exit code 1 means a package is
over its limit or failed the check. Archives are deterministic.

## Input

One self-contained page: a single `index.html` with all JS, CSS, images, fonts and sounds inlined,
built once (esbuild as in `playables/pet-fusion/tools/build.mjs`, or Vite with
`vite-plugin-singlefile`; assets imported as data URIs). It
must contain the placeholder head tag as the first element of `<head>`:

```html
<script>window.__PLAYABLE_NETWORK__="preview"</script>
```

## Per network

For each target, copy the page, replace the tag's value with the target name, then:

| Target      | Add to the page                                                        | Package                                                       |
| ----------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `preview`   | nothing                                                                | `dist/preview/index.html`                                     |
| `meta`      | nothing                                                                | `<name>-meta.zip` with `index.html` at the root               |
| `moloco`    | nothing                                                                | `<name>-moloco.html`                                          |
| `google`    | in `<head>`: the `ad.orientation` meta tag and the `exitapi.js` tag    | `<name>-google.zip` with `index.html` at the root             |
| `tiktok`    | the SDK tag in `<body>`, before the page's own script (end of `<body>` when the JS is in `<head>`) | `<name>-tiktok.zip`: `index.html` + `config.json` at the root |
| `applovin`  | nothing                                                                | `<name>-applovin.html`                                        |
| `unity`     | nothing                                                                | `<name>-unity.html`                                           |
| `mraid`     | nothing                                                                | `<name>-mraid.html`                                           |
| `mintegral` | nothing                                                                | `<name>.html`, and `<name>.zip` holding `<name>/<name>.html`  |

Exact tags, URLs and the `config.json` body are in [networks.md](networks.md).

## Rules the exporter follows

- **Zip the files, not the folder.** `index.html` must be at the root of the archive.
- **Deterministic archives:** fixed file order and timestamps, so the same input gives the same
  bytes and a diff means a real change.
- **No extras in the archive:** no source maps, no `.DS_Store`, no `__MACOSX`, no unused files.
- **Never add an `mraid.js` script tag.** MRAID containers inject `window.mraid` themselves.
- **Set `ad.orientation` and `playable_orientation` from one project setting** (`portrait`,
  `landscape` or `both`), so the two cannot disagree. A playable that follows this skill's layout
  rules is `both`: `portrait,landscape` for Google and `0` for TikTok.
- **Fail on size** before writing: the limits in networks.md, measured on the written file.
- **Print a table** of target, file, bytes and limit, and run `check-playable.mjs` on every file.
- A build without real store links is written to `preview` only.
