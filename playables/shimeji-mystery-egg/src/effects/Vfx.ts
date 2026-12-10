/** The M6 effect layers in one place: slime, blast, magic, confetti. */
import { Group, type Camera } from 'three';
import type { Fracture } from '../world/Fracture.ts';
import { Blast } from './Blast.ts';
import { Confetti } from './Confetti.ts';
import { Magic } from './Magic.ts';
import { Slime } from './Slime.ts';

export class Vfx {
  readonly root = new Group();
  readonly slime: Slime;
  readonly blast = new Blast();
  readonly magic = new Magic();
  readonly confetti = new Confetti();

  constructor(fracture: Fracture) {
    this.slime = new Slime(fracture);
    this.root.add(this.slime.root, this.blast.root, this.magic.root, this.confetti.mesh);
  }

  setViewportScale(px: number, fovDeg: number): void {
    for (const l of [...this.blast.layers, this.magic.sparkles]) l.setViewportScale(px, fovDeg);
  }

  update(dt: number, camera: Camera): void {
    this.slime.update(dt);
    this.blast.update(dt);
    this.magic.update(dt, camera);
    this.confetti.update(dt);
  }

  reset(): void {
    this.slime.reset(); this.blast.reset(); this.magic.reset(); this.confetti.reset();
  }
}
