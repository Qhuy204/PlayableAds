/**
 * Port of the app's PetStateMachine (D:/Shimeji .../petengine/PetStateMachine.kt) for the
 * end card. Same rules as the app's overlay: the phone screen is the world. The floor is
 * the line the pet stands on, the left and right screen edges are walls, the top edge is the
 * ceiling. The pet walks, climbs a wall, crawls along the ceiling, lets go and falls; it can
 * be grabbed, dragged and thrown. It never circles in depth.
 *
 * Units are "device px" like the app (pet 350 px wide); the view scales them to CSS px.
 * Device-motion physics and the multi-pet action coordinator are left out (one pet, no sensors).
 */

export type Act =
  | 'WALK' | 'FALLING' | 'DRAGGING' | 'SIT' | 'CLIMB_WALL' | 'WINK' | 'BOUNCE'
  | 'TRIP' | 'CREEP' | 'JUMP' | 'CLIMB_CEILING' | 'SIT_LOOK_UP';

/** Frame FILES per action (app index + 1, Shimeji-ee numbering). Indices the archives do not
 *  ship fall back to frame 1 like the app; moving actions fall back to the walk cycle so the
 *  pet never slides in a standing pose. */
const FRAMES: Record<Act, number[]> = {
  WALK: [1, 2, 1, 3],
  FALLING: [4],
  DRAGGING: [5, 6, 7, 8],
  SIT: [11],
  CLIMB_WALL: [12, 13, 14],
  WINK: [1],
  BOUNCE: [4],
  TRIP: [1],
  CREEP: [1, 2, 1, 3],
  JUMP: [22],
  CLIMB_CEILING: [23, 24, 25],
  SIT_LOOK_UP: [1],
};

export class Shimeji {
  // Viewport (device px).
  W = 1080; H = 2340; pet = 350; floorOffset = 0;
  /** App settings: speed 0.5-2.5 (default 1.5), random interval 1-30 s (default 5). */
  speed = 2; interval = 3;
  x = 0; y = 0;
  vx = Math.random() < 0.5 ? 62 : -62; vy = 0;
  act: Act = 'FALLING';
  facingLeft = this.vx < 0;
  private cursor = 0; private frameT = 0; private actT = 0;
  private dragging = false; private thrown = false; private wallSide = 0;

  configure(W: number, H: number, pet: number, floorOffset: number): void {
    this.W = Math.max(1, W); this.H = Math.max(1, H); this.pet = pet; this.floorOffset = Math.max(0, floorOffset);
    this.x = Math.min(Math.max(this.x, 0), this.maxX());
    this.y = Math.min(Math.max(this.y, 0), this.floorY());
  }

  /** Frame file number to show now. */
  get frame(): number { const f = FRAMES[this.act]; return f[this.cursor % f.length]; }
  get isDragging(): boolean { return this.dragging; }

  floorY(): number { return Math.max(0, this.H - this.floorOffset - this.pet); }
  maxX(): number { return Math.max(0, this.W - this.pet); }

  update(dtRaw: number): void {
    const dt = Math.min(Math.max(dtRaw, 0), 0.05);
    if (dt <= 0) return;
    this.frameT += dt; this.actT += dt;
    const fd = Math.max(0.16 / this.speed, 0.045);
    if (this.frameT >= fd) { this.frameT %= fd; this.cursor = (this.cursor + 1) % FRAMES[this.act].length; }
    if (this.dragging) return;

    switch (this.act) {
      case 'FALLING': case 'JUMP': case 'BOUNCE': {
        const g = Math.max(900, this.H * 1.05);
        this.vy += g * dt;
        this.x += this.vx * dt * (this.thrown ? 1 : 0.35 * this.speed);
        this.y += this.vy * dt;
        this.airSides();
        if (this.y >= this.floorY()) {
          this.y = this.floorY();
          const impact = this.vy;
          if (this.thrown && impact > g * 0.18) {
            this.vy = -impact * 0.3;
            this.vx *= 0.68;
            if (Math.abs(this.vy) > 120 || Math.abs(this.vx) > 90) this.set('BOUNCE'); else this.finishAir();
          } else this.finishAir();
        } else if (this.y <= 0 && this.vy < 0) { this.y = 0; this.vy = -this.vy * 0.22; }
        break;
      }
      case 'WALK': case 'CREEP': {
        this.x += this.vx * dt * this.speed;
        if (this.x <= 0 || this.x >= this.maxX()) {
          this.x = Math.min(Math.max(this.x, 0), this.maxX());
          this.wallSide = this.x <= 0 ? -1 : 1;
          this.facingLeft = this.vx > 0;
          this.vx = -this.vx;
          if (Math.random() < 0.28) this.set('CLIMB_WALL');
        }
        if (this.actT >= this.interval) this.chooseGrounded();
        break;
      }
      case 'CLIMB_WALL': {
        this.x = this.wallSide < 0 ? 0 : this.maxX();
        this.y -= 54 * dt * this.speed;
        if (this.y <= 0) { this.y = 0; this.set('CLIMB_CEILING'); }
        else if (this.actT >= this.interval * 0.7) this.set('FALLING');
        break;
      }
      case 'CLIMB_CEILING': {
        this.x += this.vx * 0.65 * dt * this.speed;
        if (this.x <= 0 || this.x >= this.maxX()) { this.vx = -this.vx; this.facingLeft = this.vx < 0; }
        this.x = Math.min(Math.max(this.x, 0), this.maxX());
        if (this.actT >= this.interval) this.set('FALLING');
        break;
      }
      default: if (this.actT >= this.interval) this.chooseGrounded();
    }
    this.sanitize();
  }

  beginDrag(): void {
    this.dragging = true; this.thrown = false; this.wallSide = 0;
    this.vx = 0; this.vy = 0;
    this.set('DRAGGING');
  }

  dragBy(dx: number, dy: number): void {
    if (!this.dragging) return;
    if (Math.abs(dx) > 0.5) this.facingLeft = dx < 0;
    this.x = Math.min(Math.max(this.x + dx, 0), this.maxX());
    this.y = Math.min(Math.max(this.y + dy, 0), this.floorY());
    this.dragEdge();
  }

  endDrag(rvx = 0, rvy = 0): void {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.wallSide !== 0) {
      this.vx = 0; this.vy = 0;
      this.facingLeft = this.wallSide > 0;
      this.set('CLIMB_WALL');
      return;
    }
    const maxV = Math.max(1600, this.H * 1.65);
    this.vx = Math.min(Math.max(rvx, -maxV), maxV) * 0.82;
    this.vy = Math.min(Math.max(rvy, -maxV), maxV) * 0.82;
    this.thrown = Math.abs(this.vx) >= 90 || Math.abs(this.vy) >= 90;
    if (Math.abs(this.vx) > 1) this.facingLeft = this.vx < 0;
    if (!this.thrown) { this.vx = Math.random() < 0.5 ? 58 : -58; this.vy = 0; }
    this.set('FALLING');
  }

  /** The app's grounded action table. */
  private chooseGrounded(): void {
    const r = Math.floor(Math.random() * 10);
    const next: Act = r <= 4 ? 'WALK' : r === 5 ? 'CREEP' : r === 6 ? 'SIT' : r === 7 ? 'WINK' : r === 8 ? 'SIT_LOOK_UP' : 'JUMP';
    if (next === 'JUMP') {
      this.thrown = false;
      this.vy = -420;
      this.vx = this.vx === 0 ? 62 : this.vx;
    } else if (Math.abs(this.vx) < 1) this.vx = Math.random() < 0.5 ? 62 : -62;
    if (Math.abs(this.vx) > 1) this.facingLeft = this.vx < 0;
    this.set(next);
  }

  private dragEdge(): void {
    const th = Math.min(Math.max(this.pet * 0.08, 6), 24);
    this.wallSide = this.x <= th ? -1 : this.x >= this.maxX() - th ? 1 : 0;
    if (this.wallSide !== 0) {
      this.x = this.wallSide < 0 ? 0 : this.maxX();
      this.facingLeft = this.wallSide > 0;
      this.set('CLIMB_WALL');
    } else this.set('DRAGGING');
  }

  private airSides(): void {
    if (this.x < 0) { this.x = 0; this.vx = Math.abs(this.vx) * (this.thrown ? 0.42 : 1); this.facingLeft = false; }
    else if (this.x > this.maxX()) { this.x = this.maxX(); this.vx = -Math.abs(this.vx) * (this.thrown ? 0.42 : 1); this.facingLeft = true; }
  }

  private finishAir(): void {
    const wasThrown = this.thrown;
    this.thrown = false;
    this.vy = 0;
    this.vx = Math.abs(this.vx) >= 38 ? Math.min(Math.max(this.vx, -96), 96) : Math.random() < 0.5 ? 58 : -58;
    this.facingLeft = this.vx < 0;
    if (wasThrown) this.set('TRIP'); else this.chooseGrounded();
  }

  private set(a: Act): void {
    if (this.act === a) return;
    this.act = a; this.actT = 0; this.frameT = 0; this.cursor = 0;
  }

  private sanitize(): void {
    if (!Number.isFinite(this.x)) this.x = 0;
    if (!Number.isFinite(this.y)) this.y = 0;
    if (!Number.isFinite(this.vx)) this.vx = 0;
    if (!Number.isFinite(this.vy)) this.vy = 0;
    this.x = Math.min(Math.max(this.x, 0), this.maxX());
    this.y = Math.min(Math.max(this.y, 0), this.floorY());
  }
}
