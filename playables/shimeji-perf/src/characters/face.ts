/**
 * Expression overlays for the projected faces. The eyes, nose, mouth and blush already come
 * from the reference textures projected onto the sculpt — this class only adds small accents
 * on top for non-neutral expressions: happy-eye arcs and an open laughing mouth. Neutral
 * shows nothing at all (the vinyl-toy printed face reads as intended).
 */
import {
  CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type Texture, Vector3,
} from 'three';
import type { FaceDef } from './designs.ts';
import { trace, type Prim } from './sdf.ts';

export type Expression = 'neutral' | 'happy' | 'excited' | 'surprised' | 'laughing' | 'playful';

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Happy closed-eye arc: a thick round-capped curve, dark brown like the printed linework. */
function happyEyeTex(): Texture {
  return tex(128, 128, (g) => {
    g.strokeStyle = '#241612';
    g.lineWidth = 17;
    g.lineCap = 'round';
    g.beginPath(); g.arc(64, 88, 38, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  });
}

/** Open laughing mouth: dark red interior, tongue, shaped to cover the printed smile. */
function openMouthTex(tongue: boolean): Texture {
  return tex(128, 96, (g) => {
    g.fillStyle = '#5c2230';
    g.beginPath();
    g.moveTo(30, 22); g.quadraticCurveTo(64, 30, 98, 22);
    g.quadraticCurveTo(94, 82, 64, 84); g.quadraticCurveTo(34, 82, 30, 22);
    g.closePath(); g.fill();
    if (tongue) {
      g.fillStyle = '#ff7a95';
      g.beginPath(); g.ellipse(64, 68, 24, 16, 0, 0, Math.PI * 2); g.fill();
    }
  });
}

/** Surprised small o-mouth. */
function oMouthTex(): Texture {
  return tex(96, 96, (g) => {
    g.fillStyle = '#5c2230';
    g.beginPath(); g.ellipse(48, 52, 15, 19, 0, 0, Math.PI * 2); g.fill();
  });
}

export class Face {
  readonly group = new Group();
  private eyes: Mesh[] = [];
  private mouth: Mesh;
  private mouthOpen: Texture;
  private mouthTongue: Texture;
  private mouthO: Texture;
  expression: Expression = 'neutral';

  /** `headPos`: the head bone's rest position, so parts sit in its local space. */
  constructor(prims: Prim[], f: FaceDef, headPos: Vector3) {
    const happy = happyEyeTex();
    this.mouthOpen = openMouthTex(false);
    this.mouthTongue = openMouthTex(true);
    this.mouthO = oMouthTex();
    const place = (x: number, y: number, lift: number, obj: Mesh) => {
      const hit = trace(prims, new Vector3(x, y, 1.5), new Vector3(0, 0, -1));
      if (!hit) { obj.visible = false; this.group.add(obj); return; }
      obj.position.copy(hit.p).addScaledVector(hit.n, lift).sub(headPos);
      obj.lookAt(obj.position.clone().add(hit.n));
      this.group.add(obj);
    };
    for (const s of [-1, 1]) {
      // Happy-eye arc covering exactly the printed eye.
      const e = new Mesh(
        new PlaneGeometry(f.eyeR * 2.1, f.eyeR * 2.1),
        new MeshBasicMaterial({ map: happy, transparent: true, depthWrite: false, side: DoubleSide }),
      );
      e.renderOrder = 3;
      e.visible = false;
      place(s * f.eyeX, f.eyeY, 0.008, e);
      this.eyes.push(e);
    }
    this.mouth = new Mesh(
      new PlaneGeometry(0.17, 0.13),
      new MeshBasicMaterial({ map: this.mouthOpen, transparent: true, depthWrite: false }),
    );
    this.mouth.renderOrder = 3;
    this.mouth.visible = false;
    place(0, f.mouthY - (f.nose === 'beak' ? 0.1 : 0.02), 0.008, this.mouth);
  }

  setExpression(e: Expression): void {
    this.expression = e;
    const arcs = e === 'happy' || e === 'excited' || e === 'laughing' || e === 'playful';
    this.eyes[0].visible = arcs;
    this.eyes[1].visible = e === 'playful' ? false : arcs; // playful winks
    const openMouth = e === 'excited' || e === 'laughing' || e === 'happy' || e === 'playful';
    const surprised = e === 'surprised';
    this.mouth.visible = openMouth || surprised;
    const m = this.mouth.material as MeshBasicMaterial;
    m.map = surprised ? this.mouthO : e === 'laughing' || e === 'playful' ? this.mouthTongue : this.mouthOpen;
    m.needsUpdate = true;
  }

  update(_dt: number): void {
    // No blink: the printed vinyl-toy eyes stay open, like the reference figures.
  }
}
