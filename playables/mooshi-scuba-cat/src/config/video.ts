import clip from '../assets/video/scuba-cat-dance.mp4';

export const VIDEO_HATCH = {
  /** The mp4, base64-encoded into the bundle. */
  data: clip,
  title: 'Surprise!',
  subtitle: 'Scuba cat dance',
  crop: [0.23, 0.27, 0.59, 0.39] as [number, number, number, number],
  size: 28,
  bottom: 38.5,
};
