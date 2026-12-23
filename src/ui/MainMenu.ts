import { CAMPAIGN_MISSIONS, getMissionsByFaction } from '../data/campaigns';
import { ALL_COMMANDERS, COMMANDERS, getCommandersByFaction } from '../data/commanders';
import { FACTIONS } from '../data/factions';
import { MAPS } from '../data/maps';
import { AudioEngine } from '../engine/AudioEngine';
import { DEFAULT_SETTINGS, SaveSystem } from '../engine/SaveSystem';
import {
  BattlePacing,
  CommanderId,
  Difficulty,
  FactionId,
  GameConfig,
  GameSettings,
  PlayerProfile,
  ReplayData,
  SaveSlot,
  VictoryCondition,
} from '../types/game';

interface MenuCallbacks {
  onStartGame: (config: GameConfig) => void;
  onLoadSave: (slot: SaveSlot) => void;
  onPlayReplay: (replay: ReplayData) => void;
  onOpenEditor: () => void;
  onSettingsChanged: (s: GameSettings) => void;
}

type MenuKey =
  | 'continue'
  | 'campaign'
  | 'skirmish'
  | 'gauntlet'
  | 'multiplayer'
  | 'training'
  | 'replay'
  | 'editor'
  | 'load'
  | 'settings'
  | 'credits'
  | 'exit';

const MENU_DESC: Record<MenuKey, { title: string; body: string }> = {
  continue: { title: 'Continue Match', body: 'Resume your most recent saved battlefield operation, including camera position and pause state.' },
  campaign: { title: 'Story Campaign', body: '3 faction storylines × 5 missions (15 total). Command Helios, Iron Pact, or Meridian across global theaters. Missions unlock in order as you clear them.' },
  skirmish: { title: 'Custom Skirmish', body: 'Configure factions, 9 commanders, 8 battlefield biomes, weather, time of day, AI difficulty, and victory conditions (HQ destruction, annihilation, or strategic-point domination).' },
  gauntlet: { title: 'Commander Gauntlet', body: 'Battle all 9 rival commanders in an ordered ladder. Pick your own faction and commander, then defeat each rival to unlock the next — the final rival fights on Brutal.' },
  multiplayer: { title: 'Multiplayer Lobby', body: 'No network multiplayer exists in this build. The deterministic 20 Hz command stream makes lockstep networking feasible, but no relay server, lobby, or transport is implemented — PvP is never simulated with local AI.' },
  training: { title: 'Combat School', body: 'Jump into a low-pressure training theater to practice base building, economy, selection, and combined arms against an Easy bot.' },
  replay: { title: 'Battle Replay', body: 'Inspect and deterministically replay recorded match command logs with pause and speed controls.' },
  editor: { title: 'Battlefield Editor', body: 'Sculpt elevation, paint terrain/biomes, place resources and strategic points, then launch directly into your custom map.' },
  load: { title: 'Load / Save Slots', body: 'Manage saved operations stored locally in your browser.' },
  settings: { title: 'System Settings', body: 'Tune fullscreen, graphics quality, shadows, particles, brightness, audio volumes, camera speed, edge scroll, UI scale, reduce-motion, and splash screens.' },
  credits: { title: 'Credits & IP', body: 'Original military strategy universe, engineering architecture, and asset details.' },
  exit: { title: 'Exit to Title', body: 'Return to the animated title screen.' },
};

interface MenuPrefs {
  faction?: FactionId;
  commander?: CommanderId;
  gauntletFaction?: FactionId;
  gauntletCommander?: CommanderId;
  pacing?: BattlePacing;
}

const PREFS_KEY = 'iron_horizon_menu_prefs_v2';

function loadPrefs(): MenuPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? (JSON.parse(raw) as MenuPrefs) : {};
  } catch {
    return {};
  }
}

function savePrefs(p: MenuPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // storage unavailable — preferences simply aren't remembered
  }
}

const LANG_LABELS: Record<GameSettings['language'], string> = {
  en: 'English',
  zh: '中文 (Chinese)',
  es: 'Español',
  de: 'Deutsch',
};

export class MainMenu {
  private root: HTMLElement;
  private audio: AudioEngine;
  private settings: GameSettings;
  private profile: PlayerProfile;
  private cb: MenuCallbacks;
  private activeKey: MenuKey = 'skirmish';
  private activeModal: HTMLElement | null = null;
  private onBackToTitle: () => void;
  private items: Array<{ key: MenuKey; label: string; primary?: boolean; badge?: string; red?: boolean }> = [];
  private prefs: MenuPrefs = loadPrefs();
  private previousFocus: HTMLElement | null = null;
  private lastHoverEl: HTMLElement | null = null;
  private latest: SaveSlot | undefined;

  constructor(
    root: HTMLElement,
    audio: AudioEngine,
    settings: GameSettings,
    profile: PlayerProfile,
    cb: MenuCallbacks,
    onBackToTitle: () => void
  ) {
    this.root = root;
    this.audio = audio;
    this.settings = settings;
    this.profile = profile;
    this.cb = cb;
    this.onBackToTitle = onBackToTitle;
    window.addEventListener('keydown', this.onWindowKeyDown);
    this.root.addEventListener('click', this.onDelegatedClick, true);
    this.root.addEventListener('mouseover', this.onDelegatedHover, true);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onWindowKeyDown);
    this.root.removeEventListener('click', this.onDelegatedClick, true);
    this.root.removeEventListener('mouseover', this.onDelegatedHover, true);
    this.closeModal();
    this.items = [];
  }

  // ---------------------------------------------------------------------------
  // Keyboard + shared SFX
  // ---------------------------------------------------------------------------

  private onWindowKeyDown = (e: KeyboardEvent) => {
    if (this.activeModal) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.audio.uiClick();
        this.closeModal();
      }
      return;
    }
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;

    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      if (this.items.length === 0) return;
      e.preventDefault();
      const cur = this.items.findIndex((i) => i.key === this.activeKey);
      const delta = e.code === 'ArrowDown' ? 1 : -1;
      const next = this.items[(Math.max(0, cur) + delta + this.items.length) % this.items.length];
      this.setActive(next.key, true);
      this.root.querySelector<HTMLButtonElement>(`.menu-item[data-key="${next.key}"]`)?.focus({ preventScroll: true });
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      const ae = document.activeElement as HTMLElement | null;
      // Focused menu buttons activate natively through their click handler.
      if (ae && ae.classList.contains('menu-item') && this.root.contains(ae)) return;
      e.preventDefault();
      this.handleAction(this.activeKey);
    }
  };

  /** Single delegated click sound for every enabled button/card in the menu and its modals. */
  private onDelegatedClick = (e: MouseEvent) => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('button, .selectable-card, .menu-item');
    if (!el) return;
    if ((el as HTMLButtonElement).disabled || el.classList.contains('locked')) return;
    this.audio.uiClick();
  };

  private onDelegatedHover = (e: MouseEvent) => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('.menu-item, .selectable-card, .btn');
    if (!el || el === this.lastHoverEl) return;
    this.lastHoverEl = el;
    if ((el as HTMLButtonElement).disabled || el.classList.contains('locked')) return;
    this.audio.uiHover();
  };

  // ---------------------------------------------------------------------------
  // Main menu screen
  // ---------------------------------------------------------------------------

  private validCampaignCleared(): string[] {
    return CAMPAIGN_MISSIONS.filter((m) => this.profile.campaignCleared.includes(m.id)).map((m) => m.id);
  }

  private validGauntletCleared(): CommanderId[] {
    return ALL_COMMANDERS.filter((c) => this.profile.gauntletCleared.includes(c.id)).map((c) => c.id);
  }

  setActive(key: MenuKey, sound = true): void {
    if (this.activeKey !== key && sound) this.audio.uiHover();
    this.activeKey = key;
    this.root.querySelectorAll<HTMLButtonElement>('.menu-item').forEach((b) => b.classList.toggle('active', b.dataset.key === key));
    this.updateInfoPanel();
  }

  private updateInfoPanel(): void {
    const d = MENU_DESC[this.activeKey];
    const h = this.root.querySelector('#menu-info-title');
    const p = this.root.querySelector('#menu-info-body');
    const extra = this.root.querySelector<HTMLElement>('#menu-info-extra');
    if (h) h.textContent = d.title;
    if (p) p.textContent = d.body;
    if (extra) {
      let text = '';
      if (this.activeKey === 'continue' && this.latest) text = `Latest: ${this.latest.name} · ${new Date(this.latest.timestamp).toLocaleString()}`;
      else if (this.activeKey === 'campaign') text = `${this.validCampaignCleared().length} / ${CAMPAIGN_MISSIONS.length} missions cleared · next mission in each storyline unlocked in order`;
      else if (this.activeKey === 'gauntlet') text = `${this.validGauntletCleared().length} / ${ALL_COMMANDERS.length} rival commanders defeated`;
      else if (this.activeKey === 'multiplayer') text = 'Status: OFFLINE — no relay server or network transport in this build.';
      else if (this.activeKey === 'replay') text = `${SaveSystem.listReplays().length} replay(s) stored locally`;
      else if (this.activeKey === 'load') text = `${SaveSystem.listSaves().length} save slot(s) stored locally`;
      else if (this.activeKey === 'training') text = 'Launches an Easy skirmish on Desert Basin with a generous starting stockpile.';
      extra.textContent = text;
      extra.style.display = text ? '' : 'none';
    }
  }

  render(): void {
    const saves = SaveSystem.listSaves();
    const latest = saves[0];
    this.latest = latest;
    const replays = SaveSystem.listReplays();
    const items = this.items = [
      ...(latest ? [{ key: 'continue' as MenuKey, label: 'Continue', primary: true, badge: latest.mapName }] : []),
      { key: 'skirmish', label: 'Skirmish', primary: !latest },
      { key: 'campaign', label: 'Campaign', badge: `${this.validCampaignCleared().length}/${CAMPAIGN_MISSIONS.length}` },
      { key: 'gauntlet', label: 'Commander Gauntlet', badge: `${this.validGauntletCleared().length}/${ALL_COMMANDERS.length}` },
      { key: 'multiplayer', label: 'Multiplayer', badge: 'OFFLINE', red: true },
      { key: 'training', label: 'Combat School' },
      { key: 'replay', label: 'Battle Replay', badge: `${replays.length}` },
      { key: 'editor', label: 'Battlefield Editor' },
      { key: 'load', label: 'Load Game', badge: `${saves.length}` },
      { key: 'settings', label: 'Settings' },
      { key: 'credits', label: 'Credits' },
      { key: 'exit', label: 'Exit to Title' },
    ];
    if (!items.some((i) => i.key === this.activeKey)) this.activeKey = 'skirmish';

    this.root.innerHTML = `
      <div class="menu-screen">
        <div class="menu-brand">
          <div class="tag">JOHNLC OSS · A FRONTLINE: GLOBAL DOMINION GAME</div>
          <h1>FRONTLINE: IRON HORIZON</h1>
          <div class="brand-lineage">GLOBAL DOMINION DNA · THREE ARMIES · NINE COMMAND DOCTRINES</div>
        </div>

        <nav class="menu-nav" id="menu-nav" aria-label="Main menu">
          ${items
            .map(
              (it) => `<button class="menu-item ${it.primary ? 'primary' : ''} ${this.activeKey === it.key ? 'active' : ''}" data-key="${it.key}">
                <span>${it.label}</span>
                ${it.badge ? `<span class="badge ${it.red ? 'red' : 'gold'}">${it.badge}</span>` : ''}
              </button>`
            )
            .join('')}
        </nav>

        <div class="menu-context">
          <div class="panel" id="menu-info-panel" aria-live="polite">
            <h2 id="menu-info-title">${MENU_DESC[this.activeKey].title}</h2>
            <p id="menu-info-body" style="color:#c9d9eb;line-height:1.45;">${MENU_DESC[this.activeKey].body}</p>
            <p id="menu-info-extra" style="margin-top:8px;color:#f0b848;font-size:0.86em;display:none;"></p>
            <div style="display:flex;gap:6px;margin-top:14px;flex-wrap:wrap;">
              <span class="badge">3 Factions</span>
              <span class="badge">9 Commanders</span>
              <span class="badge">8 Theaters</span>
              <span class="badge green">Global Dominion DNA</span>
              <span class="badge">General Challenge</span>
            </div>
            <div class="menu-keys-hint">↑/↓ select · Enter confirm · Esc close dialog · Mouse supported</div>
          </div>
        </div>

        <div class="menu-right">
          <div class="panel">
            <h3>Commander Profile</h3>
            <div style="font-weight:800;font-size:1.05em;">${this.profile.name}</div>
            <div style="color:#f0b848;font-size:0.82em;">Rank ${this.profile.rank} · ${this.profile.wins}W / ${this.profile.losses}L · ${this.profile.xp} XP</div>
            <div style="color:#9ab0c7;font-size:0.78em;margin-top:6px;">
              Field Brief: Arrow keys pan the camera, <b>Q/E</b> or MMB orbits. Select units and press <b>A</b> then click to Attack-Move, <b>G/D/H</b> for stances, <b>Ctrl+1–9</b> for control groups.
            </div>
          </div>
        </div>

        <div class="menu-bottom-left">
          <span class="badge green">LOCAL READY</span>
          <span>v2.0.0 · 20Hz Deterministic Core</span>
        </div>
        <div class="menu-bottom-right">
          <span>Multiplayer Relay: Offline (no network transport in this build)</span>
        </div>
      </div>
    `;

    const nav = this.root.querySelector('#menu-nav');
    if (!nav) return;
    nav.querySelectorAll<HTMLButtonElement>('.menu-item').forEach((btn) => {
      const k = btn.dataset.key as MenuKey;
      btn.onmouseenter = () => {
        if (this.activeKey !== k) this.setActive(k, false);
      };
      btn.onfocus = () => {
        if (this.activeKey !== k) this.setActive(k, false);
      };
      btn.onclick = () => {
        this.activeKey = k;
        this.updateInfoPanel();
        this.handleAction(k);
      };
    });
    this.updateInfoPanel();
  }

  private handleAction(key: MenuKey): void {
    switch (key) {
      case 'continue': {
        const s = SaveSystem.listSaves()[0];
        if (s) this.cb.onLoadSave(s);
        break;
      }
      case 'skirmish': this.openSkirmish(); break;
      case 'campaign': this.openCampaign(); break;
      case 'gauntlet': this.openGauntlet(); break;
      case 'multiplayer': this.openMultiplayer(); break;
      case 'training':
        this.cb.onStartGame({
          mode: 'training',
          mapId: 'desert_basin',
          biome: 'desert',
          seed: 777,
          weather: 'clear',
          timeOfDay: 13.5,
          victoryCondition: 'hq_capture',
          startingSupplies: 3200,
          teams: [
            { team: 0, name: this.profile.name, faction: 'helios', commander: 'helios_expedition', isAI: false, difficulty: 'normal' },
            { team: 1, name: 'Training Bot', faction: 'meridian', commander: 'meridian_guerrilla', isAI: true, difficulty: 'easy' },
          ],
        });
        break;
      case 'replay': this.openReplays(); break;
      case 'editor': this.cb.onOpenEditor(); break;
      case 'load': this.openLoadSlots(); break;
      case 'settings': this.openSettings(); break;
      case 'credits': this.openCredits(); break;
      case 'exit': this.openExitConfirm(); break;
    }
  }

  // ---------------------------------------------------------------------------
  // Modal plumbing
  // ---------------------------------------------------------------------------

  private openModal(title: string, html: string): HTMLElement {
    const prevFocus = document.activeElement as HTMLElement | null;
    this.closeModal();
    this.previousFocus = prevFocus && prevFocus !== document.body && this.root.contains(prevFocus) ? prevFocus : null;

    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="panel modal-card" role="dialog" aria-modal="true" aria-label="${title}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
          <h2 style="margin:0;">${title}</h2>
          <button class="btn" id="modal-close" title="Close (ESC)">ESC / Close</button>
        </div>
        <div id="modal-body">${html}</div>
      </div>
    `;
    this.root.appendChild(wrap);
    (wrap.querySelector('#modal-close') as HTMLButtonElement).onclick = () => this.closeModal();
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target === wrap) this.closeModal();
    });
    this.activeModal = wrap;
    const first = wrap.querySelector<HTMLElement>('#modal-body select, #modal-body input, #modal-body button, #modal-body [tabindex="0"]')
      ?? wrap.querySelector<HTMLElement>('#modal-close');
    first?.focus({ preventScroll: true });
    return wrap;
  }

  closeModal(): void {
    if (!this.activeModal) return;
    this.activeModal.remove();
    this.activeModal = null;
    const pf = this.previousFocus;
    this.previousFocus = null;
    if (pf && pf.isConnected) pf.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------------------
  // Skirmish setup
  // ---------------------------------------------------------------------------

  private openSkirmish(): void {
    const m = this.openModal('Custom Skirmish Setup', `
      <div class="form-grid">
        <div class="field"><label for="sk-pfac">Your Faction</label>
          <select id="sk-pfac">
            <option value="helios">Helios Defense Alliance</option>
            <option value="iron_pact">Iron Pact Directorate</option>
            <option value="meridian">Meridian Liberation Front</option>
          </select>
        </div>
        <div class="field"><label for="sk-pcmd">Your Commander</label><select id="sk-pcmd"></select></div>
        <div class="field"><label for="sk-efac">Enemy Faction</label>
          <select id="sk-efac">
            <option value="iron_pact">Iron Pact Directorate</option>
            <option value="meridian">Meridian Liberation Front</option>
            <option value="helios">Helios Defense Alliance</option>
          </select>
        </div>
        <div class="field"><label for="sk-ecmd">Enemy Commander</label><select id="sk-ecmd"></select></div>
        <div class="field"><label for="sk-map">Battlefield Map</label>
          <select id="sk-map">${MAPS.map((mp) => `<option value="${mp.id}">${mp.name} (${mp.size} × ${mp.size} · ${mp.biome})</option>`).join('')}</select>
        </div>
        <div class="field"><label for="sk-map-size">Battlefield Scale</label>
          <select id="sk-map-size">
            <option value="128" selected>Large · 128 × 128</option>
            <option value="144">Huge · 144 × 144</option>
            <option value="160">Frontier · 160 × 160</option>
            <option value="192">XXXL · 192 × 192 (Massive)</option>
            <option value="224">XXXL+ · 224 × 224 (Theater)</option>
            <option value="256">XXXL MAX · 256 × 256 (Armada)</option>
            <option value="96">Classic · 96 × 96</option>
          </select>
          <div class="field-note">Larger maps spread resources and strategic objectives farther apart.</div>
        </div>
        <div class="field"><label for="sk-diff">AI Difficulty</label>
          <select id="sk-diff">
            <option value="easy">Easy — relaxed, slow attacks, no superweapon</option>
            <option value="normal" selected>Normal — patient, delayed escalation</option>
            <option value="hard">Hard</option>
            <option value="brutal">Brutal</option>
          </select>
          <div class="field-note">Easy and Normal enemies take 1.6× and 1.3× damage from you in Skirmish.</div>
        </div>
        <div class="field"><label for="sk-pace">Battle Pace</label>
          <select id="sk-pace">
            <option value="relaxed" selected>Relaxed — long build-up before the first enemy attack</option>
            <option value="standard">Standard — balanced build-up</option>
            <option value="rapid">Rapid — early enemy pressure</option>
          </select>
          <div class="field-note">Relaxed gives you more time to build structures and train units before the AI attacks.</div>
        </div>
        <div class="field"><label for="sk-sup">Starting Supplies</label>
          <select id="sk-sup">
            <option value="1200">Standard (1,200)</option>
            <option value="2000" selected>Generous (2,000)</option>
            <option value="4000">High Economy (4,000)</option>
            <option value="25000">Sandbox Mode (25,000)</option>
          </select>
        </div>
        <div class="field" id="sk-economy-field"><label for="sk-unlimited">Economy Rules</label>
          <label class="check-field"><input id="sk-unlimited" type="checkbox" /><span>Unlimited resources, free purchases, no population limit, and stable power</span></label>
        </div>
        <div class="field"><label for="sk-vic">Victory Condition</label>
          <select id="sk-vic">
            <option value="hq_capture">HQ Destruction (destroy the enemy HQ)</option>
            <option value="annihilation">Annihilation (destroy every enemy structure)</option>
            <option value="domination">Domination (hold most strategic points for 20s)</option>
          </select>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;flex-wrap:wrap;">
        <button class="btn gold" id="sk-sandbox" title="Sandbox: unlimited player economy and no victory condition">Launch Sandbox</button>
        <button class="btn primary" id="sk-launch">Deploy Battle</button>
      </div>
    `);

    const syncCmd = (facSel: HTMLSelectElement, cmdSel: HTMLSelectElement, preferred?: string) => {
      const f = facSel.value as FactionId;
      cmdSel.innerHTML = getCommandersByFaction(f)
        .map((c) => `<option value="${c.id}">${c.name} — ${c.title}</option>`)
        .join('');
      if (preferred && getCommandersByFaction(f).some((c) => c.id === preferred)) cmdSel.value = preferred;
    };
    const pFac = m.querySelector('#sk-pfac') as HTMLSelectElement;
    const pCmd = m.querySelector('#sk-pcmd') as HTMLSelectElement;
    const eFac = m.querySelector('#sk-efac') as HTMLSelectElement;
    const eCmd = m.querySelector('#sk-ecmd') as HTMLSelectElement;

    // Restore remembered battlegroup choices (defaults to the profile's favorite faction).
    const initFac: FactionId = this.prefs.faction && FACTIONS[this.prefs.faction] ? this.prefs.faction : (FACTIONS[this.profile.favoriteFaction] ? this.profile.favoriteFaction : 'helios');
    pFac.value = initFac;
    eFac.value = initFac === 'helios' ? 'iron_pact' : initFac === 'iron_pact' ? 'meridian' : 'helios';
    syncCmd(pFac, pCmd, this.prefs.commander);
    syncCmd(eFac, eCmd);
    pFac.onchange = () => {
      syncCmd(pFac, pCmd);
      this.prefs.faction = pFac.value as FactionId;
      this.prefs.commander = pCmd.value as CommanderId;
      savePrefs(this.prefs);
    };
    const paceSel = m.querySelector('#sk-pace') as HTMLSelectElement;
    const savedPace = this.prefs.pacing && paceSel.querySelector(`option[value="${this.prefs.pacing}"]`) ? this.prefs.pacing : 'relaxed';
    paceSel.value = savedPace;
    paceSel.onchange = () => {
      this.prefs.pacing = paceSel.value as BattlePacing;
      savePrefs(this.prefs);
    };
    pCmd.onchange = () => {
      this.prefs.commander = pCmd.value as CommanderId;
      savePrefs(this.prefs);
    };
    eFac.onchange = () => syncCmd(eFac, eCmd);

    const launch = (sandbox: boolean) => {
      const map = MAPS.find((x) => x.id === (m.querySelector('#sk-map') as HTMLSelectElement).value) || MAPS[0];
      this.prefs.faction = pFac.value as FactionId;
      this.prefs.commander = pCmd.value as CommanderId;
      this.prefs.pacing = paceSel.value as BattlePacing;
      savePrefs(this.prefs);
      const cfg: GameConfig = {
        mode: sandbox ? 'sandbox' : 'skirmish',
        mapId: map.id,
        mapSize: parseInt((m.querySelector('#sk-map-size') as HTMLSelectElement).value, 10),
        biome: map.biome,
        seed: map.seed,
        weather: map.weather,
        timeOfDay: map.timeOfDay,
        victoryCondition: (m.querySelector('#sk-vic') as HTMLSelectElement).value as VictoryCondition,
        startingSupplies: sandbox ? 25000 : parseInt((m.querySelector('#sk-sup') as HTMLSelectElement).value, 10),
        pacing: paceSel.value as GameConfig['pacing'],
        unlimitedResources: sandbox || (m.querySelector('#sk-unlimited') as HTMLInputElement).checked,
        teams: [
          { team: 0, name: this.profile.name, faction: pFac.value as FactionId, commander: pCmd.value as CommanderId, isAI: false, difficulty: 'normal' },
          { team: 1, name: COMMANDERS[eCmd.value as CommanderId].name, faction: eFac.value as FactionId, commander: eCmd.value as CommanderId, isAI: true, difficulty: (m.querySelector('#sk-diff') as HTMLSelectElement).value as Difficulty },
        ],
      };
      this.closeModal();
      this.cb.onStartGame(cfg);
    };
    (m.querySelector('#sk-launch') as HTMLButtonElement).onclick = () => launch(false);
    (m.querySelector('#sk-sandbox') as HTMLButtonElement).onclick = () => launch(true);
  }

  // ---------------------------------------------------------------------------
  // Campaign
  // ---------------------------------------------------------------------------

  private openCampaign(): void {
    let selFaction: FactionId = 'helios';
    let selCommander: CommanderId = 'helios_air';
    const render = () => {
      const missions = getMissionsByFaction(selFaction);
      const factionCommanders = getCommandersByFaction(selFaction);
      if (!factionCommanders.some((c) => c.id === selCommander)) selCommander = factionCommanders[0].id;
      const body = this.activeModal?.querySelector('#modal-body');
      if (!body) return;
      const clearedCount = missions.filter((mi) => this.profile.campaignCleared.includes(mi.id)).length;
      body.innerHTML = `
        <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;align-items:center;">
          ${(['helios', 'iron_pact', 'meridian'] as FactionId[])
            .map((f) => `<button class="btn ${selFaction === f ? 'primary' : ''}" data-fac="${f}">${FACTIONS[f].name}</button>`)
            .join('')}
          <span class="badge gold" style="margin-left:auto;">${clearedCount}/${missions.length} cleared</span>
        </div>
        <div class="field" style="max-width:460px;margin-bottom:10px;"><label for="campaign-commander">Deploy Commander</label><select id="campaign-commander">${factionCommanders.map((c) => `<option value="${c.id}" ${c.id === selCommander ? 'selected' : ''}>${c.name} — ${c.title}</option>`).join('')}</select><div class="field-note">Commander doctrine and abilities apply throughout this operation.</div></div>
        <p class="modal-hint">Missions unlock in order: clear a mission to unlock the next one in that storyline. Progress saves automatically to your local profile.</p>
        <div class="card-list-grid">
          ${missions
            .map((mi, idx) => {
              const cleared = this.profile.campaignCleared.includes(mi.id);
              const prev = idx > 0 ? missions[idx - 1] : null;
              const unlocked = cleared || idx === 0 || (prev !== null && this.profile.campaignCleared.includes(prev.id));
              return `<div class="selectable-card ${unlocked ? '' : 'locked'} ${cleared ? 'cleared' : ''}" data-mid="${mi.id}" data-locked="${unlocked ? '0' : '1'}" tabindex="${unlocked ? '0' : '-1'}" role="button" aria-disabled="${unlocked ? 'false' : 'true'}" title="${unlocked ? `Deploy: ${mi.title}` : `Locked — clear ${prev ? `${prev.index}. ${prev.title}` : 'the previous mission'} first`}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <b>${mi.index}. ${mi.title}</b>
                  ${cleared ? '<span class="badge green">CLEARED</span>' : unlocked ? `<span class="badge">${mi.difficulty}</span>` : '<span class="badge">LOCKED</span>'}
                </div>
                <div style="font-size:0.78em;color:#f0b848;margin:4px 0;">${mi.location} · ${mi.objectiveType.toUpperCase()}</div>
                <p style="font-size:0.78em;color:#9ab0c7;">${mi.briefing}</p>
                ${unlocked ? '' : `<div class="lock-note">Clear ${prev ? `${prev.index}. ${prev.title}` : 'the previous mission'} to unlock.</div>`}
              </div>`;
            })
            .join('')}
        </div>
      `;
      body.querySelectorAll<HTMLButtonElement>('[data-fac]').forEach((b) => {
        b.onclick = () => { selFaction = b.dataset.fac as FactionId; render(); };
      });
      const commanderSelect = body.querySelector<HTMLSelectElement>('#campaign-commander');
      if (commanderSelect) commanderSelect.onchange = () => { selCommander = commanderSelect.value as CommanderId; };
      body.querySelectorAll<HTMLElement>('[data-mid]').forEach((card) => {
        const go = () => {
          if (card.dataset.locked === '1') return;
          const mi = CAMPAIGN_MISSIONS.find((x) => x.id === card.dataset.mid);
          if (!mi) return;
          const cmdId = selCommander;
          this.closeModal();
          this.cb.onStartGame({
            mode: 'campaign',
            missionId: mi.id,
            mapId: mi.mapId,
            biome: mi.biome,
            seed: 5000 + mi.index * 137,
            weather: mi.weather,
            timeOfDay: mi.timeOfDay,
            victoryCondition: 'hq_capture',
            startingSupplies: mi.startingSupplies,
            teams: [
              { team: 0, name: this.profile.name, faction: mi.faction, commander: cmdId, isAI: false, difficulty: 'normal' },
              { team: 1, name: COMMANDERS[mi.enemyCommander].name, faction: mi.enemyFaction, commander: mi.enemyCommander, isAI: true, difficulty: mi.difficulty },
            ],
          });
        };
        card.onclick = go;
        card.onkeydown = (e) => {
          if (e.code === 'Enter' || e.code === 'Space') {
            e.preventDefault();
            go();
          }
        };
      });
    };
    this.openModal('Campaign Operations (3 × 5 Missions)', '');
    render();
  }

  // ---------------------------------------------------------------------------
  // Commander Gauntlet
  // ---------------------------------------------------------------------------

  private openGauntlet(): void {
    let fac: FactionId = this.prefs.gauntletFaction && FACTIONS[this.prefs.gauntletFaction] ? this.prefs.gauntletFaction : this.profile.favoriteFaction;
    if (!FACTIONS[fac]) fac = 'helios';

    const render = () => {
      const body = this.activeModal?.querySelector('#modal-body');
      if (!body) return;
      const cmds = getCommandersByFaction(fac);
      const cmd: CommanderId = (this.prefs.gauntletCommander && cmds.some((c) => c.id === this.prefs.gauntletCommander)
        ? this.prefs.gauntletCommander
        : cmds[0].id) as CommanderId;
      body.innerHTML = `
        <div class="gauntlet-setup">
          <div class="field"><label for="g-fac">Your Faction</label>
            <select id="g-fac">${(['helios', 'iron_pact', 'meridian'] as FactionId[]).map((f) => `<option value="${f}" ${f === fac ? 'selected' : ''}>${FACTIONS[f].name}</option>`).join('')}</select>
          </div>
          <div class="field"><label for="g-cmd">Your Commander</label>
            <select id="g-cmd">${cmds.map((c) => `<option value="${c.id}" ${c.id === cmd ? 'selected' : ''}>${c.name} — ${c.title}</option>`).join('')}</select>
          </div>
        </div>
        <p class="modal-hint">Defeat all 9 rival commanders in order. Each victory unlocks the next rival and is recorded in your profile. The final rival fights on Brutal.</p>
        <div class="card-list-grid">
          ${ALL_COMMANDERS.map((c, idx) => {
            const cleared = this.profile.gauntletCleared.includes(c.id);
            const prev = idx > 0 ? ALL_COMMANDERS[idx - 1] : null;
            const unlocked = cleared || idx === 0 || (prev !== null && this.profile.gauntletCleared.includes(prev.id));
            const diff: Difficulty = idx >= 8 ? 'brutal' : idx >= 6 ? 'hard' : idx >= 3 ? 'normal' : 'easy';
            return `<div class="selectable-card ${unlocked ? '' : 'locked'} ${cleared ? 'cleared' : ''}" data-cid="${c.id}" data-idx="${idx}" data-locked="${unlocked ? '0' : '1'}" tabindex="${unlocked ? '0' : '-1'}" role="button" aria-disabled="${unlocked ? 'false' : 'true'}" title="${unlocked ? `Challenge ${c.name}` : `Locked — defeat ${prev?.name ?? 'the previous rival'} first`}">
              <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                <b>#${idx + 1} ${c.name}</b>
                ${cleared ? '<span class="badge green">DEFEATED</span>' : unlocked ? `<span class="badge gold">${diff.toUpperCase()}</span>` : '<span class="badge">LOCKED</span>'}
              </div>
              <div style="font-size:0.78em;color:${c.accentColor};margin:3px 0;">${c.title} · ${FACTIONS[c.faction].shortName}</div>
              <div style="font-size:0.75em;color:#9ab0c7;">${c.bio}</div>
              ${unlocked ? '' : `<div class="lock-note">Defeat #${idx} ${prev?.name ?? 'previous rival'} to unlock.</div>`}
            </div>`;
          }).join('')}
        </div>
        <div class="modal-foot">Selecting an unlocked rival deploys immediately with the battlegroup chosen above.</div>
      `;
      const facSel = body.querySelector<HTMLSelectElement>('#g-fac') as HTMLSelectElement;
      const cmdSel = body.querySelector<HTMLSelectElement>('#g-cmd') as HTMLSelectElement;
      facSel.onchange = () => {
        fac = facSel.value as FactionId;
        this.prefs.gauntletFaction = fac;
        delete this.prefs.gauntletCommander;
        savePrefs(this.prefs);
        render();
        this.activeModal?.querySelector<HTMLSelectElement>('#g-fac')?.focus({ preventScroll: true });
      };
      cmdSel.onchange = () => {
        this.prefs.gauntletCommander = cmdSel.value as CommanderId;
        savePrefs(this.prefs);
      };
      body.querySelectorAll<HTMLElement>('[data-cid]').forEach((card) => {
        const go = () => {
          if (card.dataset.locked === '1') return;
          const idx = parseInt(card.dataset.idx || '0', 10);
          const opp = COMMANDERS[card.dataset.cid as CommanderId];
          if (!opp) return;
          const map = MAPS[idx % MAPS.length];
          const playerCmd = (cmdSel.value as CommanderId) || cmd;
          const diff: Difficulty = idx >= 8 ? 'brutal' : idx >= 6 ? 'hard' : idx >= 3 ? 'normal' : 'easy';
          this.prefs.gauntletFaction = fac;
          this.prefs.gauntletCommander = playerCmd;
          savePrefs(this.prefs);
          this.closeModal();
          this.cb.onStartGame({
            mode: 'gauntlet',
            gauntletIndex: idx,
            mapId: map.id,
            biome: map.biome,
            seed: map.seed + idx * 33,
            weather: map.weather,
            timeOfDay: map.timeOfDay,
            victoryCondition: 'hq_capture',
            startingSupplies: 2200,
            teams: [
              { team: 0, name: this.profile.name, faction: fac, commander: playerCmd, isAI: false, difficulty: 'normal' },
              { team: 1, name: opp.name, faction: opp.faction, commander: opp.id, isAI: true, difficulty: diff },
            ],
          });
        };
        card.onclick = go;
        card.onkeydown = (e) => {
          if (e.code === 'Enter' || e.code === 'Space') {
            e.preventDefault();
            go();
          }
        };
      });
    };
    this.openModal('Commander Gauntlet (9 Rivals)', '');
    render();
  }

  // ---------------------------------------------------------------------------
  // Multiplayer (honest offline state)
  // ---------------------------------------------------------------------------

  private openMultiplayer(): void {
    this.openModal('Multiplayer Lobby', `
      <div class="panel" style="border-color:rgba(255,76,91,0.45);margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
          <span class="badge red">OFFLINE</span>
          <b>No Signaling / Relay Server Connected</b>
        </div>
        <p style="color:#c9d9eb;font-size:0.86em;line-height:1.5;">
          Multiplayer is <b>not available</b> in this build and is never faked with local AI. There is no WebSocket/WebRTC transport, lobby, matchmaking, or relay server yet.
          The core simulation (<code>src/sim/Simulation.ts</code>) is deterministic — 20 Hz fixed timestep, seeded PRNG, serialized <code>SimCommand</code> log — which makes lockstep networking feasible for future work.
        </p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn primary" id="mp-go-skirmish">Play Skirmish vs AI</button>
        <button class="btn" id="mp-go-replay">Inspect Command Replay</button>
      </div>
    `);
    (this.activeModal!.querySelector('#mp-go-skirmish') as HTMLButtonElement).onclick = () => this.openSkirmish();
    (this.activeModal!.querySelector('#mp-go-replay') as HTMLButtonElement).onclick = () => this.openReplays();
  }

  // ---------------------------------------------------------------------------
  // Replays & saves
  // ---------------------------------------------------------------------------

  private openReplays(): void {
    const replays = SaveSystem.listReplays();
    const m = this.openModal('Battle Replays', replays.length === 0
      ? '<p style="color:#9ab0c7;">No replays recorded yet. Finish any Skirmish, Campaign, Gauntlet, or Combat School match and its deterministic command log will appear here.</p>'
      : replays.map((r) => `
        <div class="selectable-card" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap;">
          <div>
            <b>${r.name}</b>
            <div style="font-size:0.78em;color:#9ab0c7;">${Math.round(r.durationSeconds)}s · ${r.commands.length} commands · ${new Date(r.timestamp).toLocaleString()}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn primary" data-play="${r.id}">Watch</button>
            <button class="btn danger" data-del="${r.id}">Delete</button>
          </div>
        </div>
      `).join(''));
    m.querySelectorAll<HTMLButtonElement>('[data-play]').forEach((b) => {
      b.onclick = () => {
        const rep = replays.find((x) => x.id === b.dataset.play);
        if (rep) {
          this.closeModal();
          this.cb.onPlayReplay(rep);
        }
      };
    });
    m.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) => {
      b.onclick = () => {
        SaveSystem.deleteReplay(b.dataset.del!);
        this.closeModal();
        this.previousFocus = null;
        this.render(); // refresh the replay count badge behind the modal
        this.openReplays();
      };
    });
  }

  private openLoadSlots(): void {
    const saves = SaveSystem.listSaves();
    const m = this.openModal('Load Saved Game', saves.length === 0
      ? '<p style="color:#9ab0c7;">No saved operations yet. Save anytime during a battle using the top bar or the ESC pause menu.</p>'
      : saves.map((s) => `
        <div class="selectable-card" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap;">
          <div>
            <b>${s.name}</b>
            <div style="font-size:0.78em;color:#9ab0c7;">${s.mode.toUpperCase()} · ${s.mapName} · ${FACTIONS[s.faction]?.shortName ?? s.faction} · ${Math.round(s.elapsedSeconds)}s · ${new Date(s.timestamp).toLocaleString()}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn primary" data-load="${s.id}">Load</button>
            <button class="btn danger" data-del="${s.id}">Delete</button>
          </div>
        </div>
      `).join(''));
    m.querySelectorAll<HTMLButtonElement>('[data-load]').forEach((b) => {
      b.onclick = () => {
        const s = saves.find((x) => x.id === b.dataset.load);
        if (s) {
          this.closeModal();
          this.cb.onLoadSave(s);
        }
      };
    });
    m.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) => {
      b.onclick = () => {
        SaveSystem.deleteSave(b.dataset.del!);
        this.closeModal();
        this.previousFocus = null;
        this.render(); // refresh the save counter and Continue entry — must happen BEFORE reopening the modal
        this.openLoadSlots();
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------

  private openSettings(): void {
    // Read the stored settings again: fullscreen can change outside this modal (Esc key).
    this.settings = SaveSystem.loadSettings();
    const s = this.settings;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const m = this.openModal('System Settings', `
      <div class="form-grid">
        <div class="field"><label for="st-lang">Language (saved preference)</label>
          <select id="st-lang">${(Object.keys(LANG_LABELS) as Array<GameSettings['language']>).map((l) => `<option value="${l}" ${s.language === l ? 'selected' : ''}>${LANG_LABELS[l]}</option>`).join('')}</select>
          <div class="field-note">UI text is English-only in this build; your choice is stored for future localization.</div>
        </div>
        <div class="field"><label for="st-gfx">Graphics Quality</label>
          <select id="st-gfx">
            <option value="low" ${s.graphicsQuality === 'low' ? 'selected' : ''}>Low (1x pixel ratio, 1024 shadows)</option>
            <option value="medium" ${s.graphicsQuality === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="high" ${s.graphicsQuality === 'high' ? 'selected' : ''}>High (2048 shadows)</option>
            <option value="ultra" ${s.graphicsQuality === 'ultra' ? 'selected' : ''}>Ultra (4096 shadows)</option>
          </select>
        </div>
        <div class="field"><label for="st-shd">Shadows</label>
          <select id="st-shd"><option value="1" ${s.shadows ? 'selected' : ''}>On</option><option value="0" ${!s.shadows ? 'selected' : ''}>Off</option></select>
        </div>
        <div class="field"><label for="st-par">Battlefield Effects</label>
          <select id="st-par"><option value="1" ${s.particles ? 'selected' : ''}>On</option><option value="0" ${!s.particles ? 'selected' : ''}>Reduced</option></select>
        </div>
        <div class="field"><label for="st-br">Brightness (<span id="st-br-val">${pct(s.brightness)}</span>)</label>
          <input id="st-br" type="range" min="0.75" max="1.35" step="0.05" value="${s.brightness}" />
        </div>
        <div class="field"><label for="st-edge">Edge Scroll</label>
          <select id="st-edge"><option value="1" ${s.edgeScroll ? 'selected' : ''}>Enabled</option><option value="0" ${!s.edgeScroll ? 'selected' : ''}>Disabled</option></select>
        </div>
        <div class="field"><label for="st-cs">Camera Pan Speed (<span id="st-cs-val">${s.cameraSpeed}</span>)</label>
          <input id="st-cs" type="range" min="14" max="48" step="2" value="${s.cameraSpeed}" />
        </div>
        <div class="field"><label for="st-ui">UI Scale (<span id="st-ui-val">${pct(s.uiScale)}</span>)</label>
          <input id="st-ui" type="range" min="0.8" max="1.3" step="0.05" value="${s.uiScale}" />
        </div>
        <div class="field"><label for="st-mv">Master Volume (<span id="st-mv-val">${pct(s.masterVolume)}</span>)</label>
          <input id="st-mv" type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" />
        </div>
        <div class="field"><label for="st-muv">Music Volume (<span id="st-muv-val">${pct(s.musicVolume)}</span>)</label>
          <input id="st-muv" type="range" min="0" max="1" step="0.05" value="${s.musicVolume}" />
        </div>
        <div class="field"><label for="st-sfv">SFX Volume (<span id="st-sfv-val">${pct(s.sfxVolume)}</span>)</label>
          <input id="st-sfv" type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
        </div>
        <div class="field"><label for="st-voice">Voice / Radio Volume (<span id="st-voice-val">${pct(s.voiceVolume)}</span>)</label>
          <input id="st-voice" type="range" min="0" max="1" step="0.05" value="${s.voiceVolume}" />
        </div>
        <div class="field"><label for="st-rm">Reduce Motion</label>
          <select id="st-rm"><option value="0" ${!s.reduceMotion ? 'selected' : ''}>Off (animated battlefield)</option><option value="1" ${s.reduceMotion ? 'selected' : ''}>On (calm static camera)</option></select>
        </div>
        <div class="field"><label for="st-skip">Skip Splash Screens</label>
          <select id="st-skip"><option value="0" ${!s.skipSplash ? 'selected' : ''}>No — play studio &amp; engine splashes</option><option value="1" ${s.skipSplash ? 'selected' : ''}>Yes — go straight to loading / title</option></select>
        </div>
        <div class="field"><label for="st-fs">Fullscreen</label>
          <select id="st-fs"><option value="1" ${s.fullscreen ? 'selected' : ''}>On — fill the whole screen</option><option value="0" ${!s.fullscreen ? 'selected' : ''}>Off — windowed</option></select>
          <div class="field-note">Esc leaves fullscreen and turns this setting off.</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:16px;flex-wrap:wrap;">
        <button class="btn" id="st-reset" title="Fill the form with default values (press Save & Apply to keep them)">Reset to Defaults</button>
        <div style="display:flex;gap:8px;">
          <button class="btn" id="st-cancel">Cancel</button>
          <button class="btn primary" id="st-save">Save &amp; Apply</button>
        </div>
      </div>
    `);

    const el = <T extends HTMLElement>(id: string) => m.querySelector(id) as T;
    const bindRange = (id: string, valId: string, fmt: (v: number) => string) => {
      const input = el<HTMLInputElement>(id);
      const label = el<HTMLElement>(valId);
      input.oninput = () => { label.textContent = fmt(parseFloat(input.value)); };
    };
    bindRange('#st-br', '#st-br-val', pct);
    bindRange('#st-cs', '#st-cs-val', (v) => `${v}`);
    bindRange('#st-ui', '#st-ui-val', pct);
    bindRange('#st-mv', '#st-mv-val', pct);
    bindRange('#st-muv', '#st-muv-val', pct);
    bindRange('#st-sfv', '#st-sfv-val', pct);
    bindRange('#st-voice', '#st-voice-val', pct);

    el<HTMLButtonElement>('#st-reset').onclick = () => {
      const d = DEFAULT_SETTINGS;
      el<HTMLSelectElement>('#st-lang').value = d.language;
      el<HTMLSelectElement>('#st-gfx').value = d.graphicsQuality;
      el<HTMLSelectElement>('#st-shd').value = d.shadows ? '1' : '0';
      el<HTMLSelectElement>('#st-par').value = d.particles ? '1' : '0';
      el<HTMLInputElement>('#st-br').value = String(d.brightness);
      el<HTMLElement>('#st-br-val').textContent = pct(d.brightness);
      el<HTMLSelectElement>('#st-edge').value = d.edgeScroll ? '1' : '0';
      el<HTMLInputElement>('#st-cs').value = String(d.cameraSpeed);
      el<HTMLElement>('#st-cs-val').textContent = String(d.cameraSpeed);
      el<HTMLInputElement>('#st-ui').value = String(d.uiScale);
      el<HTMLElement>('#st-ui-val').textContent = pct(d.uiScale);
      for (const [id, valId, v] of [
        ['#st-mv', '#st-mv-val', d.masterVolume],
        ['#st-muv', '#st-muv-val', d.musicVolume],
        ['#st-sfv', '#st-sfv-val', d.sfxVolume],
        ['#st-voice', '#st-voice-val', d.voiceVolume],
      ] as Array<[string, string, number]>) {
        el<HTMLInputElement>(id).value = String(v);
        el<HTMLElement>(valId).textContent = pct(v);
      }
      el<HTMLSelectElement>('#st-rm').value = d.reduceMotion ? '1' : '0';
      el<HTMLSelectElement>('#st-skip').value = d.skipSplash ? '1' : '0';
      el<HTMLSelectElement>('#st-fs').value = d.fullscreen ? '1' : '0';
    };
    el<HTMLButtonElement>('#st-cancel').onclick = () => this.closeModal();
    el<HTMLButtonElement>('#st-save').onclick = () => {
      // Replace (never mutate) the settings object so every consumer sees the new reference.
      const next: GameSettings = {
        ...this.settings,
        firstLaunchDone: true,
        language: el<HTMLSelectElement>('#st-lang').value as GameSettings['language'],
        graphicsQuality: el<HTMLSelectElement>('#st-gfx').value as GameSettings['graphicsQuality'],
        shadows: el<HTMLSelectElement>('#st-shd').value === '1',
        particles: el<HTMLSelectElement>('#st-par').value === '1',
        brightness: parseFloat(el<HTMLInputElement>('#st-br').value),
        edgeScroll: el<HTMLSelectElement>('#st-edge').value === '1',
        cameraSpeed: parseFloat(el<HTMLInputElement>('#st-cs').value),
        uiScale: parseFloat(el<HTMLInputElement>('#st-ui').value),
        masterVolume: parseFloat(el<HTMLInputElement>('#st-mv').value),
        musicVolume: parseFloat(el<HTMLInputElement>('#st-muv').value),
        sfxVolume: parseFloat(el<HTMLInputElement>('#st-sfv').value),
        voiceVolume: parseFloat(el<HTMLInputElement>('#st-voice').value),
        reduceMotion: el<HTMLSelectElement>('#st-rm').value === '1',
        skipSplash: el<HTMLSelectElement>('#st-skip').value === '1',
        fullscreen: el<HTMLSelectElement>('#st-fs').value === '1',
      };
      this.settings = next;
      SaveSystem.saveSettings(next);
      this.cb.onSettingsChanged(next);
      this.closeModal();
    };
  }

  private openCredits(): void {
    this.openModal('Credits & Originality', `
      <p style="line-height:1.5;color:#c9d9eb;">
        <b style="color:#2ef2ff;">JohnLC OSS</b> is the studio brand behind this original strategy project.
      </p>
      <p style="margin-top:10px;line-height:1.5;color:#c9d9eb;">
        <b>FRONTLINE: IRON HORIZON</b> is an original 3D RTS built with TypeScript, Three.js (WebGL2), Vite, procedural battlefield rendering, Web Audio synthesis, and a deterministic 20 Hz simulation engine.
      </p>
      <p style="margin-top:10px;color:#9ab0c7;line-height:1.5;">
        Faction lore, 9 commander doctrines, unit stats, audio progressions, and code are original IP created for this project. No art, audio, names, or code were taken from existing RTS games.
      </p>
      <p style="margin-top:10px;color:#9ab0c7;line-height:1.5;">
        Known limitations in this build: no network multiplayer, unit transport capacity is not simulated, and the UI is English-only. See the README for the full, honest capability list.
      </p>
    `);
  }

  private openExitConfirm(): void {
    const m = this.openModal('Return to Title Screen?', `
      <p style="color:#c9d9eb;margin-bottom:14px;">Leave the command menu and return to the animated title screen?</p>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button class="btn" id="ex-no">Cancel</button>
        <button class="btn danger" id="ex-yes">Return to Title</button>
      </div>
    `);
    (m.querySelector('#ex-no') as HTMLButtonElement).onclick = () => this.closeModal();
    (m.querySelector('#ex-yes') as HTMLButtonElement).onclick = () => {
      this.closeModal();
      this.onBackToTitle();
    };
  }
}
