import { DamageType } from '../types/game';

/** Procedural original Web Audio synthesizer: SFX, UI clicks, radio barks, and dynamic soundtrack. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private unlocked = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicMood: 'menu' | 'base' | 'combat' | 'victory' | 'defeat' = 'menu';

  masterVolume = 0.7;
  musicVolume = 0.38;
  sfxVolume = 0.7;
  voiceVolume = 0.7;

  unlock(): void {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.musicGain.gain.value = this.musicVolume;
      this.sfxGain.gain.value = this.sfxVolume;
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.unlocked = true;
      this.startMusicLoop();
    } catch {
      // Headless or blocked audio
    }
  }

  applyVolumes(master: number, music: number, sfx: number, voice: number): void {
    this.masterVolume = master;
    this.musicVolume = music;
    this.sfxVolume = sfx;
    this.voiceVolume = voice;
    if (this.masterGain) this.masterGain.gain.value = master;
    if (this.musicGain) this.musicGain.gain.value = music;
    if (this.sfxGain) this.sfxGain.gain.value = sfx;
  }

  setMood(mood: 'menu' | 'base' | 'combat' | 'victory' | 'defeat'): void {
    this.musicMood = mood;
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    // Original brooding tactical brass/synth bass progression with adaptive pad + combat pulse
    const menuNotes = [55, 55, 65.41, 61.74, 49, 49, 58.27, 55];
    const baseNotes = [65.41, 65.41, 73.42, 65.41, 58.27, 58.27, 65.41, 55];
    const combatNotes = [82.41, 82.41, 98.0, 82.41, 73.42, 82.41, 110.0, 98.0];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const table = this.musicMood === 'combat' ? combatNotes : this.musicMood === 'base' ? baseNotes : menuNotes;
      const step = this.musicStep % table.length;
      const freq = this.musicMood === 'victory' ? 130.81 : this.musicMood === 'defeat' ? 49 : table[step];
      this.musicStep++;

      // Bass stem
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = this.musicMood === 'combat' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.musicMood === 'combat' ? 540 : 290, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.76);

      // Harmony pad stem on every 4th step
      if (step % 4 === 0 && this.musicMood !== 'defeat') {
        const pad = this.ctx.createOscillator();
        const padFilter = this.ctx.createBiquadFilter();
        const padGain = this.ctx.createGain();
        pad.type = 'sine';
        pad.frequency.setValueAtTime(freq * 2, now);
        padFilter.type = 'lowpass';
        padFilter.frequency.setValueAtTime(this.musicMood === 'combat' ? 680 : 420, now);
        padGain.gain.setValueAtTime(0.001, now);
        padGain.gain.linearRampToValueAtTime(0.06, now + 0.35);
        padGain.gain.exponentialRampToValueAtTime(0.001, now + 2.8);
        pad.connect(padFilter);
        padFilter.connect(padGain);
        padGain.connect(this.musicGain);
        pad.start(now);
        pad.stop(now + 2.9);
      }

      // Subtle tactical percussion pulse during combat
      if (this.musicMood === 'combat' && step % 2 === 0) {
        const kick = this.ctx.createOscillator();
        const kickGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(115, now);
        kick.frequency.exponentialRampToValueAtTime(36, now + 0.14);
        kickGain.gain.setValueAtTime(0.14, now);
        kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        kick.connect(kickGain);
        kickGain.connect(this.musicGain);
        kick.start(now);
        kick.stop(now + 0.18);
      }
    }, 780);
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol = 0.14): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private noise(dur: number, cutoff: number, vol = 0.18): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
  }

  uiClick(): void {
    this.tone(620, 420, 0.06, 'square', 0.05);
  }

  uiHover(): void {
    this.tone(480, 520, 0.03, 'triangle', 0.03);
  }

  splashSting(): void {
    this.tone(110, 220, 0.45, 'sawtooth', 0.08);
    setTimeout(() => this.tone(220, 330, 0.55, 'triangle', 0.09), 180);
  }

  weapon(type: DamageType): void {
    if (type === 'bullet') this.noise(0.06, 2200, 0.06);
    else if (type === 'autocannon') { this.noise(0.08, 1600, 0.08); this.tone(240, 120, 0.07, 'square', 0.05); }
    else if (type === 'cannon') { this.noise(0.22, 650, 0.16); this.tone(160, 48, 0.22, 'sawtooth', 0.12); }
    else if (type === 'artillery' || type === 'bomb') { this.noise(0.32, 420, 0.2); this.tone(120, 35, 0.35, 'sawtooth', 0.14); }
    else if (type === 'missile' || type === 'at_rocket') { this.noise(0.18, 1800, 0.09); this.tone(420, 180, 0.18, 'triangle', 0.05); }
    else if (type === 'energy') this.tone(920, 280, 0.14, 'sawtooth', 0.09);
    else if (type === 'emp') this.tone(540, 90, 0.32, 'sine', 0.14);
    else this.noise(0.14, 900, 0.1);
  }

  explosion(intensity = 1): void {
    const vol = Math.min(0.3, 0.16 * intensity);
    this.noise(0.35 * Math.min(2, intensity), 520, vol);
    this.tone(100, 28, 0.4 * Math.min(2, intensity), 'sine', vol * 0.8);
  }

  alert(): void {
    this.tone(740, 740, 0.1, 'square', 0.08);
    setTimeout(() => this.tone(560, 560, 0.12, 'square', 0.08), 110);
  }

  superweaponWarning(): void {
    for (let i = 0; i < 3; i++) {
      setTimeout(() => this.tone(520, 880, 0.25, 'sawtooth', 0.11), i * 320);
    }
  }

  buildComplete(): void {
    this.tone(330, 440, 0.1, 'triangle', 0.08);
    setTimeout(() => this.tone(440, 660, 0.14, 'triangle', 0.08), 90);
  }

  radioAck(faction?: 'helios' | 'iron_pact' | 'meridian'): void {
    // Crisp tactical radio chirp acknowledgement with distinct faction pitch signature
    if (this.voiceVolume <= 0.02) return;
    const base = faction === 'iron_pact' ? 760 : faction === 'meridian' ? 1040 : 1280;
    const end = faction === 'iron_pact' ? 520 : faction === 'meridian' ? 880 : 960;
    this.tone(base, end, 0.045, faction === 'iron_pact' ? 'triangle' : 'sine', 0.045 * this.voiceVolume);
    setTimeout(() => this.tone(end * 0.9, base * 0.92, 0.055, 'triangle', 0.032 * this.voiceVolume), 55);
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.ctx?.close().catch(() => {});
  }
}
