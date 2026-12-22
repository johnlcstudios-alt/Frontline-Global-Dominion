import * as THREE from 'three';
import { WeatherType } from '../types/game';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  vrx: number;
  vry: number;
  scale: number;
  life: number;
  maxLife: number;
  gravity: number;
  color: THREE.Color;
  fadeScale: boolean;
}

/** High-performance pooled instanced effects for explosions, debris, smoke, and weather. */
export class ParticleSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly maxCount = 2400;
  private particles: Particle[] = [];
  private cursor = 0;
  private dummy = new THREE.Object3D();
  private weatherTimer = 0;
  private weather: WeatherType = 'clear';
  private bounds = 64;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.IcosahedronGeometry(0.5, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.04 });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxCount; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, new THREE.Color(0xffffff));
      this.particles.push({
        active: false,
        x: 0, y: -100, z: 0,
        vx: 0, vy: 0, vz: 0,
        rotX: 0, rotY: 0, vrx: 0, vry: 0,
        scale: 0, life: 0, maxLife: 1, gravity: 0,
        color: new THREE.Color(0xffffff),
        fadeScale: true,
      });
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }

  setWeather(weather: WeatherType, bounds = 64): void {
    this.weather = weather;
    this.bounds = bounds;
  }

  private alloc(): Particle {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxCount;
    return p;
  }

  spawn(opts: {
    x: number; y: number; z: number;
    vx?: number; vy?: number; vz?: number;
    scale?: number; life?: number; gravity?: number;
    color: string | number; fadeScale?: boolean;
  }): void {
    const p = this.alloc();
    p.active = true;
    p.x = opts.x; p.y = opts.y; p.z = opts.z;
    p.vx = opts.vx ?? 0; p.vy = opts.vy ?? 0; p.vz = opts.vz ?? 0;
    p.rotX = Math.random() * 6; p.rotY = Math.random() * 6;
    p.vrx = (Math.random() - 0.5) * 8; p.vry = (Math.random() - 0.5) * 8;
    p.scale = opts.scale ?? 0.35;
    p.life = opts.life ?? 0.6;
    p.maxLife = p.life;
    p.gravity = opts.gravity ?? 9.8;
    p.color.set(opts.color);
    p.fadeScale = opts.fadeScale ?? true;
  }

  explosion(x: number, y: number, z: number, intensity = 1, baseColor = '#ff8c2b'): void {
    const count = Math.min(48, Math.round(16 * intensity));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 6.5) * intensity;
      const isSmoke = i % 3 === 0;
      const isDebris = i % 5 === 0;
      this.spawn({
        x: x + (Math.random() - 0.5) * 0.5,
        y: y + 0.3 + Math.random() * 0.4,
        z: z + (Math.random() - 0.5) * 0.5,
        vx: Math.cos(a) * spd,
        vy: (isSmoke ? 2.5 : 3.5 + Math.random() * 6.0) * intensity,
        vz: Math.sin(a) * spd,
        scale: (isSmoke ? 0.55 : isDebris ? 0.32 : 0.42) * Math.min(1.8, intensity),
        life: isSmoke ? 1.1 + Math.random() * 0.8 : 0.45 + Math.random() * 0.55,
        gravity: isSmoke ? -1.4 : 11.5,
        color: isSmoke ? '#3a3836' : isDebris ? '#4a4340' : i % 2 === 0 ? '#ffe16b' : baseColor,
      });
    }
  }

  empRing(x: number, y: number, z: number, radius = 4, color = '#2ef2ff'): void {
    const count = 28;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.spawn({
        x: x + Math.cos(a) * 0.5,
        y: y + 0.5,
        z: z + Math.sin(a) * 0.5,
        vx: Math.cos(a) * radius * 2.2,
        vy: 0.4,
        vz: Math.sin(a) * radius * 2.2,
        scale: 0.48,
        life: 0.55,
        gravity: 0,
        color,
      });
    }
  }

  muzzleFlash(x: number, y: number, z: number, color = '#ffe07d'): void {
    for (let i = 0; i < 4; i++) {
      this.spawn({
        x, y, z,
        vx: (Math.random() - 0.5) * 2.5,
        vy: Math.random() * 2.0,
        vz: (Math.random() - 0.5) * 2.5,
        scale: 0.24,
        life: 0.14,
        gravity: 0,
        color,
      });
    }
  }

  smokePlume(x: number, y: number, z: number, count = 18): void {
    for (let i = 0; i < count; i++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * 4,
        y: y + 0.4,
        z: z + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 1.2 + Math.random() * 1.4,
        vz: (Math.random() - 0.5) * 0.8,
        scale: 0.9 + Math.random() * 0.7,
        life: 2.8 + Math.random() * 1.5,
        gravity: -0.3,
        color: '#b8b4aa',
      });
    }
  }

  orbitalBeam(x: number, y: number, z: number, color = '#2ef2ff'): void {
    for (let h = 0; h < 24; h++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * 0.7,
        y: y + h * 1.1,
        z: z + (Math.random() - 0.5) * 0.7,
        scale: 0.85,
        life: 0.65,
        gravity: 0,
        color: h % 2 === 0 ? '#ffffff' : color,
      });
    }
    this.explosion(x, y, z, 2.2, color);
    this.empRing(x, y, z, 6.5, color);
  }

  collapseDebris(x: number, y: number, z: number, size = 2.5, color = '#666b73'): void {
    for (let i = 0; i < 40; i++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * size,
        y: y + Math.random() * 2.5,
        z: z + (Math.random() - 0.5) * size,
        vx: (Math.random() - 0.5) * 7,
        vy: 2 + Math.random() * 6,
        vz: (Math.random() - 0.5) * 7,
        scale: 0.3 + Math.random() * 0.25,
        life: 1.0 + Math.random() * 0.9,
        gravity: 13,
        color: i % 3 === 0 ? '#2b2826' : color,
      });
    }
  }

  update(dt: number, camTargetX: number, camTargetZ: number, enabled = true): void {
    if (enabled && this.weather !== 'clear' && this.weather !== 'fog') {
      this.weatherTimer += dt;
      if (this.weatherTimer >= 0.03) {
        this.weatherTimer = 0;
        const n = this.weather === 'rain' ? 10 : this.weather === 'snow' ? 6 : 8;
        for (let i = 0; i < n; i++) {
          const wx = Math.max(0, Math.min(this.bounds, camTargetX + (Math.random() - 0.5) * 44));
          const wz = Math.max(0, Math.min(this.bounds, camTargetZ + (Math.random() - 0.5) * 44));
          if (this.weather === 'rain') {
            this.spawn({ x: wx, y: 18, z: wz, vx: 1.5, vy: -22, vz: 0.5, scale: 0.12, life: 0.9, gravity: 0, color: '#9cd6ff', fadeScale: false });
          } else if (this.weather === 'snow') {
            this.spawn({ x: wx, y: 16, z: wz, vx: Math.sin(wx) * 1.2, vy: -3.5, vz: 0.8, scale: 0.22, life: 4.5, gravity: 0, color: '#f0f7ff', fadeScale: false });
          } else if (this.weather === 'sandstorm') {
            this.spawn({ x: wx - 10, y: 2 + Math.random() * 6, z: wz, vx: 16, vy: -0.5, vz: 3, scale: 0.28, life: 1.8, gravity: 0, color: '#d9b57e', fadeScale: true });
          }
        }
      }
    }

    for (let i = 0; i < this.maxCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.25 && p.gravity > 0) {
        p.y = 0.25;
        p.vy *= -0.35;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.rotX += p.vrx * dt;
      p.rotY += p.vry * dt;
      const ratio = p.fadeScale ? Math.max(0.01, p.life / p.maxLife) : 1;
      const sc = p.scale * ratio;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rotX, p.rotY, 0);
      this.dummy.scale.set(sc, sc, sc);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
