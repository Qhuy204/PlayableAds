/**
 * Fixed front camera. Framing is solved per aspect ratio: the pedestal fills a set fraction of
 * the width in portrait, a minimum world height is always visible, and a view offset places the
 * egg where the layout wants it (centered-high in portrait, left column in landscape).
 * Shake and push-in are additive and never touch input.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import { CONFIG } from '../config/spec.ts';

const C = CONFIG.camera;

export class CameraManager {
  readonly camera = new PerspectiveCamera(C.fov, 1, C.near, C.far);
  private target = new Vector3(C.target.x, C.target.y, C.target.z);
  private dir = new Vector3();
  private dist = 10;
  private shakeAmp = 0;
  private shakeT = 0;
  /** 0..1 push-in amount (character reveal, magic). */
  push = 0;
  landscape = false;
  reducedMotion = false;

  fit(w: number, h: number): void {
    const cam = this.camera;
    const aspect = w / h;
    cam.aspect = aspect;
    this.landscape = aspect > 1.05;
    const tanV = Math.tan((C.fov * Math.PI) / 360);
    const halfW = CONFIG.pedestal.radius / C.pedestalWidthFit;
    // Landscape gives the scene the left ~64% of the screen.
    const usableAspect = this.landscape ? aspect * 0.64 : aspect;
    const dW = halfW / (tanV * usableAspect);
    const dH = C.minHalfHeight / tanV;
    this.dist = Math.max(dW, dH);
    const el = (C.elevation * Math.PI) / 180;
    this.dir.set(0, Math.sin(el), Math.cos(el));
    const ox = this.landscape ? (0.5 - C.landscapeEggX) * w : 0;
    const oy = (0.5 - C.eggScreenY) * h;
    cam.setViewOffset(w, h, ox, oy, w, h);
    this.apply(0);
  }

  shake(amp: number): void {
    if (this.reducedMotion) amp *= 0.3;
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }

  apply(dt: number): void {
    const cam = this.camera;
    const d = this.dist * (1 - 0.08 * this.push);
    cam.position.copy(this.target).addScaledVector(this.dir, d);
    this.shakeT += dt;
    if (this.shakeAmp > 0.0005) {
      const a = this.shakeAmp;
      cam.position.x += Math.sin(this.shakeT * 71) * a;
      cam.position.y += Math.sin(this.shakeT * 53 + 1.3) * a * 0.7;
      this.shakeAmp *= Math.exp(-dt * 9);
    } else this.shakeAmp = 0;
    cam.lookAt(this.target);
    cam.updateProjectionMatrix();
  }
}
