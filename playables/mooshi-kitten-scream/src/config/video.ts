import clip from '../assets/video/kitten-scream.mp4';

export const VIDEO_HATCH = {
  /** The mp4, base64-encoded into the bundle. */
  data: clip,
  title: 'Surprise!',
  subtitle: 'Kitten reaction',
  crop: [0.00, 0.00, 0.94, 1.00] as [number, number, number, number],
  size: 29,
  bottom: 38.5,
};
