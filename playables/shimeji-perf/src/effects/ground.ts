import { CONFIG } from '../config/spec.ts';

const P = CONFIG.pedestal;

/** Height of whatever is under (x, z): the nest seat, the pedestal top or the floor. */
export function groundAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  return r < P.radius - 0.05 ? (r < P.innerRadius ? P.seatY : P.topY) : 0;
}
