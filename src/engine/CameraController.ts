import * as THREE from 'three';

export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  target = new THREE.Vector3(32, 1, 32);
  distance = 36;
  private targetDistance = 36;
  yaw = Math.PI * 0.25; // classic isometric 45° angle
  pitch = 0.88; // ~50° tilt down
  minDistance = 14;
  maxDistance = 72;
  bounds = 64;
  speed = 28;
  edgeScroll = true;

  private keys = new Set<string>();
  private draggingMMB = false;
  private lastMouse = { x: 0, y: 0 };
  private mousePos = { x: -1, y: -1 };
  private shakeTime = 0;
  private shakeStrength = 0;
  private boundEl: HTMLElement;

  constructor(camera: THREE.PerspectiveCamera, el: HTMLElement, bounds = 64) {
    this.camera = camera;
    this.boundEl = el;
    this.bounds = bounds;
    this.bindEvents();
    this.apply(0);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    this.keys.add(e.code);
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private onMouseMove = (e: MouseEvent) => {
    this.mousePos.x = e.clientX;
    this.mousePos.y = e.clientY;
    if (this.draggingMMB) {
      const dx = e.clientX - this.lastMouse.x;
      const dy = e.clientY - this.lastMouse.y;
      this.yaw -= dx * 0.007;
      this.pitch = Math.max(0.45, Math.min(1.25, this.pitch + dy * 0.005));
      this.lastMouse = { x: e.clientX, y: e.clientY };
    }
  };
  private onMouseDown = (e: MouseEvent) => {
    if (e.button === 1) {
      this.draggingMMB = true;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      e.preventDefault();
    }
  };
  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 1) this.draggingMMB = false;
  };
  private onWheel = (e: WheelEvent) => {
    if (e.target !== this.boundEl && !this.boundEl.contains(e.target as Node)) return;
    this.targetDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.targetDistance + Math.sign(e.deltaY) * 3.5));
  };
  private onMouseLeave = () => {
    this.mousePos.x = -1;
    this.mousePos.y = -1;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('mouseleave', this.onMouseLeave);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('mouseleave', this.onMouseLeave);
  }

  focusOn(x: number, z: number, dist?: number): void {
    this.target.x = Math.max(4, Math.min(this.bounds - 4, x));
    this.target.z = Math.max(4, Math.min(this.bounds - 4, z));
    if (dist !== undefined) this.setDistance(dist);
  }

  setDistance(distance: number, immediate = false): void {
    this.targetDistance = Math.max(this.minDistance, Math.min(this.maxDistance, distance));
    if (immediate) this.distance = this.targetDistance;
  }

  shake(strength: number, duration = 0.25): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  update(dt: number, allowInput = true): void {
    // Exponential damping makes wheel zoom and event focus feel deliberate while
    // remaining frame-rate independent. Distance remains the actual camera state.
    this.distance += (this.targetDistance - this.distance) * (1 - Math.exp(-dt * 11));
    if (allowInput) {
      let forward = 0;
      let right = 0;
      // Camera pans with the arrow keys + edge scroll + MMB drag; WASD stay free for unit commands (A attack-move, S stop, etc.).
      // Q/E orbit, mouse wheel zooms.
      if (this.keys.has('ArrowUp')) forward += 1;
      if (this.keys.has('ArrowDown')) forward -= 1;
      if (this.keys.has('ArrowRight')) right += 1;
      if (this.keys.has('ArrowLeft')) right -= 1;
      if (this.keys.has('KeyQ')) this.yaw += dt * 1.4;
      if (this.keys.has('KeyE')) this.yaw -= dt * 1.4;

      if (this.edgeScroll && this.mousePos.x >= 0 && !this.draggingMMB) {
        const margin = 12;
        if (this.mousePos.x < margin) right -= 0.7;
        else if (this.mousePos.x > window.innerWidth - margin) right += 0.7;
        if (this.mousePos.y < margin) forward += 0.7;
        else if (this.mousePos.y > window.innerHeight - margin) forward -= 0.7;
      }

      if (forward !== 0 || right !== 0) {
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        const rgtX = Math.cos(this.yaw);
        const rgtZ = -Math.sin(this.yaw);
        const moveScale = (this.speed * (this.distance / 32)) * dt;
        this.target.x += (fwdX * forward + rgtX * right) * moveScale;
        this.target.z += (fwdZ * forward + rgtZ * right) * moveScale;
        this.target.x = Math.max(2, Math.min(this.bounds - 2, this.target.x));
        this.target.z = Math.max(2, Math.min(this.bounds - 2, this.target.z));
      }
    }

    this.apply(dt);
  }

  apply(dt: number): void {
    const horiz = Math.cos(this.pitch) * this.distance;
    const vert = Math.sin(this.pitch) * this.distance;
    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const m = this.shakeStrength * (this.shakeTime > 0 ? 1 : 0);
      sx = (Math.random() - 0.5) * m;
      sy = (Math.random() - 0.5) * m;
      if (this.shakeTime <= 0) this.shakeStrength = 0;
    }

    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horiz + sx,
      this.target.y + vert + sy,
      this.target.z + Math.cos(this.yaw) * horiz
    );
    this.camera.lookAt(this.target);
  }
}
