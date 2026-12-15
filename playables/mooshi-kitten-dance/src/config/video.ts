import clip from '../assets/video/three-kittens-dance.mp4';

export const VIDEO_HATCH = {
  /** The mp4, base64-encoded into the bundle. */
  data: clip,
  title: 'Surprise!',
  subtitle: 'Three kittens dancing',
  crop: [0.00, 0.36, 1.00, 0.53] as [number, number, number, number],
  size: 26,
  bottom: 38.5,
};
