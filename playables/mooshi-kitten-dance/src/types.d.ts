declare module '*.webp' { const src: string; export default src; }
/** Base64 of the file (esbuild loader "base64"). */
declare module '*.mp4' { const base64: string; export default base64; }
/** The network this bundle was built for (esbuild define in tools/build.mjs); undefined outside a build. */
declare const __PLAYABLE_BUILD__: string | undefined;
declare const __SHIMEJI_VARIANT__: {
  names: Record<'tabby' | 'husky' | 'penguin', string>;
  hint: 'hammer' | 'wand' | 'feather';
} | undefined;
