# mooshi-kitten-dance

- Source: `Three Kittens Dancing to Spencer & Hill Cool Green Screen.mp4`
- Bundled asset: `src/assets/video/three-kittens-dance.mp4`
- Encoded: H.264 Main, 720x1280, 24 fps target, CRF 28, AAC 96 kbps, fast-start MP4.
- Duration: 11.48 seconds.
- Compressed size: 790,913 bytes.
- `npm run build` inlines the video in `dist/index.html` as base64 (esbuild loader `.mp4: base64`);
  `HatchVideo` turns it into a Blob URL when the egg first hatches and keys the green on the GPU.
  Ad networks ban outside files, so there is no `dist/assets/`.
- Exported for Google Ads only (`npm run export`): the HTML is 2.3-2.8 MB, over Meta's 2 MB HTML cap.
