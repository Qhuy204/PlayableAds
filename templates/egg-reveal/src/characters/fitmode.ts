/**
 * Silhouette fitting view (?view=fit&char=tabby&cam=front|side): the character in a flat
 * translucent magenta over its reference cut-out, orthographic camera, no world dressing.
 * The reference plane is calibrated so the image's content rows map exactly onto the
 * sculpt's height (feet at y=0), centers aligned — proportion differences show directly.
 */
import {
  DoubleSide, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, SRGBColorSpace, Scene, TextureLoader, Vector3,
} from 'three';
import { Character, type CharacterId } from './Character.ts';
import { REFS, REF_IMG } from './refs.ts';

export interface FitState {
  cam: OrthographicCamera;
  character: Character;
  update: (dt: number) => void;
}

export async function setupFit(scene: Scene, charId: CharacterId, camKind: 'front' | 'side'): Promise<FitState> {
  const c = new Character(charId);
  // mag=1: flat magenta overlay for silhouette fitting; otherwise the real projected material.
  const magenta = new URLSearchParams(location.search).get('mag') === '1';
  if (magenta) {
    c.root.traverse((o) => { if ((o as Mesh).isMesh && o !== c.mesh) o.visible = false; });
    c.mesh.material = new MeshBasicMaterial({ color: 0xff2a88, transparent: true, opacity: 0.55, depthWrite: false });
  }

  c.mesh.geometry.computeBoundingBox();
  const bb = c.mesh.geometry.boundingBox!;
  const size = bb.getSize(new Vector3());
  const ctr = bb.getCenter(new Vector3());
  c.root.position.set(-ctr.x, -bb.min.y, -ctr.z);
  scene.add(c.root);
  const H = size.y;

  // Reference plane: content rows [y0,y1] span exactly [0,H]; content center column at x=0 (front)
  // or at the sculpt's center z (side).
  const ref = REFS[charId][camKind];
  const tex = await new TextureLoader().loadAsync(REF_IMG[charId][camKind]);
  tex.colorSpace = SRGBColorSpace;
  const upr = H / (ref.y1 - ref.y0); // units per image row
  const planeH = 512 * upr;
  const planeW = planeH * (ref.w / 512);
  const plane = new Mesh(
    new PlaneGeometry(planeW, planeH),
    new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide }),
  );
  const contentCx = (ref.x0 + ref.x1) / 2;
  const dx = (contentCx / ref.w - 0.5) * planeW; // where the content center lands on the plane
  const dy = ref.y1 * upr - planeH / 2; // plane y so that content bottom row sits at y=0
  if (camKind === 'front') {
    plane.position.set(-dx, dy - 0, bb.min.z - ctr.z - 0.35);
  } else {
    plane.rotation.y = Math.PI / 2;
    // Anchor at the nose: the reference faces image-left, so its content's left column is
    // the nose tip; the sculpt's nose is its max z. Tail length differences stay visible.
    const noseZ = bb.max.z - ctr.z;
    plane.position.set(bb.min.x - ctr.x - 0.35, dy, noseZ - planeW / 2 + (ref.x0 / ref.w) * planeW);
  }
  scene.add(plane);

  const half = (H / 2) * 1.08;
  const cam = new OrthographicCamera(-half, half, half, -half, 0.1, 30);
  if (camKind === 'front') {
    cam.position.set(0, H / 2, 6);
    cam.lookAt(0, H / 2, 0);
  } else {
    cam.position.set(6, H / 2, 0);
    cam.lookAt(0, H / 2, 0);
  }
  // Static rest pose: never advance the mixer, so the silhouette is the pure sculpt.
  return { cam, character: c, update: () => undefined };
}
