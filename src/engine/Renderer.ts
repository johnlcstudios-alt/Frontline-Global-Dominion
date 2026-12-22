import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BIOME_PALETTES } from '../data/palettes';
import { BiomeId, GameSettings, WeatherType } from '../types/game';

/** Manages the RTS battlefield renderer, daylight, atmospheric haze, and soft cloud layer. */
export class BattlefieldRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private cloudsGroup = new THREE.Group();
  private timeOfDay = 14.0;
  private biome: BiomeId = 'desert';
  private weather: WeatherType = 'clear';
  /** Unmasked GPU renderer string reported by the live WebGL context (used by first-launch hardware detection). */
  readonly gpuRenderer: string = 'unknown GPU';

  constructor(container: HTMLElement, settings: GameSettings) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: settings.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) this.gpuRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? 'unknown GPU');
    } catch {
      // GPU info unavailable — keep the conservative default string
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.graphicsQuality === 'ultra' ? 2 : 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05 * settings.brightness;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a2a3d');
    this.scene.fog = new THREE.FogExp2('#c9b898', 0.0085);

    // Neutral image-based fill keeps painted metal and glass readable in every theater and time.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.5, 280);

    this.hemi = new THREE.HemisphereLight('#dce8f5', '#42483f', 1.05);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff2d1', 2.25);
    this.sun.position.set(42, 62, 34);
    this.sun.castShadow = settings.shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 5;
    this.sun.shadow.camera.far = 160;
    const d = 48;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun);

    this.buildCloudLayer();
    this.scene.add(this.cloudsGroup);

    window.addEventListener('resize', this.onResize);
  }

  private buildCloudLayer(): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, transparent: true, opacity: 0.58, roughness: 1, depthWrite: false });
    for (let i = 0; i < 14; i++) {
      const cluster = new THREE.Group();
      const lobes = 3 + (i % 3);
      for (let b = 0; b < lobes; b++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat);
        puff.scale.set(2.6 + ((i + b) % 3), .48 + (b % 2) * .12, 1.4 + ((i * 2 + b) % 2));
        puff.position.set((b - (lobes - 1) / 2) * 2.5, Math.sin(b) * .18, Math.cos(b * 1.8) * .35);
        cluster.add(puff);
      }
      cluster.position.set((i * 9) % 85 - 10, 18 + (i % 5) * 2.5, (i * 13) % 85 - 10);
      this.cloudsGroup.add(cluster);
    }
  }

  applyEnvironment(biome: BiomeId, weather: WeatherType, timeOfDay: number): void {
    this.biome = biome;
    this.weather = weather;
    this.timeOfDay = timeOfDay;
    this.updateAtmosphere();
  }

  private updateAtmosphere(): void {
    const pal = BIOME_PALETTES[this.biome];
    const t = ((this.timeOfDay % 24) + 24) % 24;
    const isNight = t < 5.5 || t > 20;
    const isSunset = !isNight && (t < 7.5 || t > 17.5);

    const sky = new THREE.Color(isNight ? pal.skyNight : isSunset ? pal.skySunset : pal.skyDay);
    this.scene.background = sky;

    const fogDensity =
      this.weather === 'fog' ? 0.022 :
      this.weather === 'sandstorm' ? 0.018 :
      this.weather === 'rain' ? 0.012 :
      this.weather === 'snow' ? 0.013 : 0.0065;
    const fogColor = this.weather === 'sandstorm' ? '#c9a36b' : isNight ? pal.skyNight : pal.fogColor;
    this.scene.fog = new THREE.FogExp2(fogColor, fogDensity);

    this.sun.color.set(isNight ? '#6e94cc' : isSunset ? '#ffad70' : pal.sunColor);
    this.sun.intensity = isNight ? 0.45 : isSunset ? 1.55 : this.weather === 'rain' ? 1.15 : 2.25;
    this.hemi.intensity = isNight ? 0.48 : 1.05;

    const angle = ((t - 6) / 12) * Math.PI;
    this.sun.position.set(
      32 + Math.cos(angle) * 52,
      Math.max(16, Math.sin(angle) * 60 + 20),
      32 + Math.sin(angle * 0.5) * 32
    );
  }

  applySettings(settings: GameSettings): void {
    this.renderer.shadowMap.enabled = settings.shadows;
    this.sun.castShadow = settings.shadows;
    const mapSize = settings.graphicsQuality === 'low' || settings.graphicsQuality === 'medium' ? 1024 : settings.graphicsQuality === 'ultra' ? 4096 : 2048;
    if (this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      // Force three.js to reallocate the shadow render target at the new resolution.
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.renderer.toneMappingExposure = 1.05 * settings.brightness;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.graphicsQuality === 'ultra' ? 2 : settings.graphicsQuality === 'low' ? 1 : 1.5));
  }

  tick(dt: number, advanceDay = false): void {
    if (advanceDay) {
      this.timeOfDay = (this.timeOfDay + dt * 0.04) % 24;
      this.updateAtmosphere();
    }
    for (const c of this.cloudsGroup.children) {
      c.position.x += dt * 0.7;
      if (c.position.x > 84) c.position.x = -18;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private onResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
