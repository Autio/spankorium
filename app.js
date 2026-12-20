import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BODY_MODELS, BOTTOM_SHAPES, buildAnatomyMesh } from './anatomy-mesh.js';
import { GluteSoftBodyPhysics, TISSUE_PRESETS } from './glute-physics.js';
import { UNDERWEAR_STYLES, UNDERWEAR_COLORS, createUnderwearRig } from './underwear.js';
import { createHairAndHeadRig } from './hair-rig.js';
import { VirtualImplementRig, IMPLEMENT_TYPES } from './implement-rig.js';
import { SpankelPartyGame, pickRandomChallenger } from './party-game.js';
import { SpankelPartyMusic } from './party-music.js';
import { WebcamSpankController } from './webcam-controller.js';

// ---------------------------------------------------------------------------
// 1. Procedural Micro-Skin Grain Texture
// ---------------------------------------------------------------------------
function createSkinGrainTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < size * size; i++) {
    const n = 122 + Math.floor(rand() * 16);
    const idx = i * 4;
    data[idx] = n;
    data[idx + 1] = n;
    data[idx + 2] = n;
    data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

// ---------------------------------------------------------------------------
// 2. Procedural Tactile Impact, Arcade Blip, Penalty Buzzer & Fanfare Audio
// ---------------------------------------------------------------------------
class TactileAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.vocalsEnabled = true;
    this.lastVocalTime = 0;
    this.breathBuffer = null;
  }

  _ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        // Soft shared noise buffer for airy vocal breathiness
        const len = Math.floor(this.ctx.sampleRate * 0.6);
        this.breathBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = this.breathBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this._ensureCtx();
  }

  /**
   * Formant-synthesized gentle "Ooh~" & "Aah~" vocal reactions pitched naturally
   * for Gyals vs. Guys and dynamically shaped by GENTLE / FIRM / SPANKO! momentum.
   */
  playVocalReaction(momentum = 0.5, gender = 'female') {
    if (!this.enabled || !this.vocalsEnabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this.lastVocalTime < 0.21) return; // avoid muddy overlap on rapid combos
    this.lastVocalTime = now;

    const isMale = gender === 'male';
    const isGentle = momentum < 0.36;
    const isSpanko = momentum >= 0.66;

    // Choose expressive vowel formants: Gentle -> soft "Ooh~", Firm -> "Oh/Aah~", SPANKO -> "Aah/Ooh!"
    const VOWELS = {
      ooh: [330, 820, 2450],
      oh: [490, 960, 2500],
      aah: [740, 1220, 2650],
    };
    let vKey = 'oh';
    if (isGentle) vKey = Math.random() < 0.72 ? 'ooh' : 'oh';
    else if (isSpanko) vKey = Math.random() < 0.60 ? 'aah' : 'ooh';
    else vKey = Math.random() < 0.55 ? 'aah' : 'oh';

    const tractScale = isMale ? 0.88 : 1.13;
    const formants = VOWELS[vKey].map((f) => f * tractScale);

    // Base pitch & graceful melodic inflection
    const jitter = 0.94 + Math.random() * 0.12;
    const baseF0 = (isMale ? 132 : 285) * jitter;
    const startF0 = baseF0 * (isGentle ? 0.96 : isSpanko ? 1.06 : 1.0);
    const peakF0 = baseF0 * (isGentle ? 1.12 : isSpanko ? 1.38 : 1.22);
    const endF0 = baseF0 * (isGentle ? 0.90 : 0.86);

    const dur = isGentle ? 0.32 : isSpanko ? 0.48 : 0.37;
    const peakGain = isGentle ? 0.13 : isSpanko ? 0.21 : 0.16;

    // Slight natural physiological reaction delay (45ms after skin slap)
    const t0 = now + 0.045;

    // Warm glottal source (sawtooth + soft triangle sub-harmonic + gentle vibrato)
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startF0, t0);
    osc.frequency.exponentialRampToValueAtTime(peakF0, t0 + dur * 0.32);
    osc.frequency.exponentialRampToValueAtTime(endF0, t0 + dur);

    // Subtle natural vocal vibrato (5.4 Hz)
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.setValueAtTime(5.4, t0);
    vibGain.gain.setValueAtTime(baseF0 * 0.014, t0);
    vib.connect(vibGain).connect(osc.frequency);

    // Smooth glottal lowpass warmth (removes harsh buzzer edge!)
    const warmLP = ctx.createBiquadFilter();
    warmLP.type = 'lowpass';
    warmLP.frequency.setValueAtTime(isMale ? 2200 : 3200, t0);

    // Soft breathy aspiration layer
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = this.breathBuffer;
    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(isGentle ? 0.22 : 0.16, t0);

    const sourceSum = ctx.createGain();
    osc.connect(warmLP).connect(sourceSum);
    breathSrc.connect(breathGain).connect(sourceSum);

    // Master vocal amplitude envelope (gentle smooth swell & airy tail)
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + dur * 0.24);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.55, t0 + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    // Parallel 3-formant vocal tract resonators (F1, F2, F3)
    const fWeights = [1.0, 0.58, 0.20];
    const fQs = [5.2, 7.0, 9.0];
    for (let k = 0; k < 3; k++) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(formants[k], t0);
      // Slight gentle vowel opening glide during the exhale
      bp.frequency.linearRampToValueAtTime(formants[k] * (isGentle ? 0.94 : 1.05), t0 + dur);
      bp.Q.setValueAtTime(fQs[k], t0);

      const fg = ctx.createGain();
      fg.gain.setValueAtTime(fWeights[k], t0);

      sourceSum.connect(bp).connect(fg).connect(env);
    }

    env.connect(ctx.destination);

    osc.start(t0);
    vib.start(t0);
    breathSrc.start(t0);
    osc.stop(t0 + dur + 0.04);
    vib.stop(t0 + dur + 0.04);
    breathSrc.stop(t0 + dur + 0.04);
  }

  playSlap(strength = 1.0) {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gainScale = Math.min(1.0, 0.18 + strength * 0.34);

    const bufferSize = Math.floor(ctx.sampleRate * 0.085);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const ch = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.exp(-i / (ctx.sampleRate * 0.016));
      ch[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950 + strength * 420, now);
    bp.Q.setValueAtTime(1.1, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(gainScale * 0.62, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    noise.connect(bp).connect(nGain).connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135 + strength * 18, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.095);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(gainScale * 0.54, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(oGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playComboChime(combo = 1, isPanache = false, tierId = 'firm') {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const baseFreq = pentatonic[Math.min(pentatonic.length - 1, Math.max(0, combo - 1))];

    const notes = isPanache
      ? [baseFreq, baseFreq * 1.25, baseFreq * 1.5]
      : tierId === 'gentle'
        ? [baseFreq * 1.5]
        : [baseFreq];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = tierId === 'gentle' ? 'sine' : 'triangle';
      const t0 = now + idx * 0.032;
      osc.frequency.setValueAtTime(freq, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(isPanache ? 0.15 : 0.11, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + (isPanache ? 0.28 : 0.19));
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.30);
    });
  }

  playPenaltyBuzzer() {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [138, 130].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const t0 = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.linearRampToValueAtTime(freq * 0.72, t0 + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    });
  }

  /**
   * Comedic cartoon slide-boing / rubber-ducky honk for funny overspank penalties!
   */
  playComedyBonk() {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Cheeky descending slide-whistle boing with wobble
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.28);

    const wob = ctx.createOscillator();
    const wobG = ctx.createGain();
    wob.frequency.setValueAtTime(22, now);
    wobG.gain.setValueAtTime(34, now);
    wob.connect(wobG).connect(osc.frequency);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.20, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    wob.start(now);
    osc.stop(now + 0.32);
    wob.stop(now + 0.32);
  }

  /**
   * ABSOLUTELY CRAZAYY multi-layered cartoon slapstick alarm when hitting the front groin/pelvic zone:
   *  1. Boxing-ring bell DING-DING-DING!
   *  2. Wild pinball ricochet siren warble!
   *  3. Dramatic sky-high falsetto / operatic vocal squeak!
   *  4. Rubbery cartoon spring boing!
   */
  playCrazayyGroinSound(gender = 'female') {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const isMale = gender === 'male';

    // 1. Rapid Boxing-Bell "DING-DING-DING!" (inharmonic metallic gong chimes)
    [0, 0.13, 0.26].forEach((offset, idx) => {
      const t0 = now + offset;
      const base = 920 + idx * 140;
      [1, 1.51, 2.39].forEach((mult, mIdx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * mult, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14 / (mIdx + 1), t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
        osc.connect(g).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.38);
      });
    });

    // 2. Wild Pinball / Cartoon Ricochet Siren Warble
    const siren = ctx.createOscillator();
    siren.type = 'sawtooth';
    siren.frequency.setValueAtTime(420, now);
    siren.frequency.exponentialRampToValueAtTime(1480, now + 0.24);
    siren.frequency.exponentialRampToValueAtTime(290, now + 0.56);
    siren.frequency.exponentialRampToValueAtTime(1260, now + 0.72);

    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.setValueAtTime(21, now);
    lfoG.gain.setValueAtTime(210, now);
    lfo.connect(lfoG).connect(siren.frequency);

    const sFilter = ctx.createBiquadFilter();
    sFilter.type = 'bandpass';
    sFilter.frequency.setValueAtTime(1200, now);
    sFilter.Q.setValueAtTime(2.4, now);

    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.16, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);

    siren.connect(sFilter).connect(sGain).connect(ctx.destination);
    siren.start(now);
    lfo.start(now);
    siren.stop(now + 0.78);
    lfo.stop(now + 0.78);

    // 3. Dramatic Cartoon Sky-High Falsetto / Operatic Vocal Swoop!
    if (this.vocalsEnabled) {
      const vOsc = ctx.createOscillator();
      vOsc.type = 'sawtooth';
      const fStart = isMale ? 165 : 360;
      const fPeak = isMale ? 720 : 880; // hilarious sudden soprano falsetto jump!
      vOsc.frequency.setValueAtTime(fStart, now + 0.03);
      vOsc.frequency.exponentialRampToValueAtTime(fPeak, now + 0.19);
      vOsc.frequency.exponentialRampToValueAtTime(fPeak * 0.84, now + 0.62);

      const vVib = ctx.createOscillator();
      const vVibG = ctx.createGain();
      vVib.frequency.setValueAtTime(11.5, now);
      vVibG.gain.setValueAtTime(36, now);
      vVib.connect(vVibG).connect(vOsc.frequency);

      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(isMale ? 560 : 780, now);
      f1.Q.setValueAtTime(5.0, now);

      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(0.001, now + 0.03);
      vGain.gain.linearRampToValueAtTime(0.24, now + 0.14);
      vGain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);

      vOsc.connect(f1).connect(vGain).connect(ctx.destination);
      vOsc.start(now + 0.03);
      vVib.start(now + 0.03);
      vOsc.stop(now + 0.68);
      vVib.stop(now + 0.68);
    }

    // 4. Giant Rubbery Cartoon Spring Boing!
    const boing = ctx.createOscillator();
    boing.type = 'triangle';
    boing.frequency.setValueAtTime(115, now + 0.05);
    boing.frequency.exponentialRampToValueAtTime(490, now + 0.34);
    const bLfo = ctx.createOscillator();
    const bLfoG = ctx.createGain();
    bLfo.frequency.setValueAtTime(16, now + 0.05);
    bLfoG.gain.setValueAtTime(75, now + 0.05);
    bLfo.connect(bLfoG).connect(boing.frequency);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.22, now + 0.05);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    boing.connect(bGain).connect(ctx.destination);
    boing.start(now + 0.05);
    bLfo.start(now + 0.05);
    boing.stop(now + 0.50);
    bLfo.stop(now + 0.50);
  }

  playArcadeBlip(high = false) {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(high ? 880 : 620, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playCountdownBeep(sec = 3) {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = { 3: 523.25, 2: 659.25, 1: 880.0 };
    const f = freqs[sec] || 587.33;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.06, now + 0.14);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(f * 0.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(g);
    sub.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.26);
    sub.stop(now + 0.26);
  }

  playRoundOverHorn() {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Punchy arcade finish brass/gong hit!
    [261.63, 392.0, 523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.76);
    });
  }

  playVictoryFanfare() {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t0 = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    });
  }
}

// ---------------------------------------------------------------------------
// 3. Scene Setup & Studio Lighting
// ---------------------------------------------------------------------------
const viewport = document.getElementById('viewport');
const popupsLayer = document.getElementById('popups-layer');
const penaltyFlashEl = document.getElementById('penalty-flash');
const countdownStampEl = document.getElementById('countdown-stamp');
const targetWorldLabel = document.getElementById('target-world-label');
const twlTierEl = document.getElementById('twl-tier');
const twlCueEl = document.getElementById('twl-cue');
const hazardWorldLabel = document.getElementById('hazard-world-label');
const challengerBanner = document.getElementById('challenger-banner');
const attractMarqueeEl = document.getElementById('attract-marquee');
const attractTextEl = document.getElementById('attract-text');
const idleSpankHintEl = document.getElementById('idle-spank-hint');
const buildToast = document.getElementById('build-toast');
const summaryEl = document.getElementById('active-summary');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x130711, 0.14);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.05, 25);
camera.position.set(0.40, -0.02, 1.12);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.42;
controls.maxDistance = 3.8;
controls.target.set(0, -0.06, 0.02);
controls.update();

// Sultry Velvet-Club Studio Glamour Lighting (Champagne Key + Rose-Magenta Rim + Warm Amber Bounce)
const keyLight = new THREE.DirectionalLight(0xffe6d8, 2.50);
keyLight.position.set(1.5, 1.85, 2.0);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 0.4;
keyLight.shadow.camera.far = 7.0;
keyLight.shadow.camera.left = -0.9;
keyLight.shadow.camera.right = 0.9;
keyLight.shadow.camera.top = 1.2;
keyLight.shadow.camera.bottom = -1.2;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const frontKeyLight = new THREE.DirectionalLight(0xffd2c4, 1.35);
frontKeyLight.position.set(-1.3, 1.35, -1.9);
scene.add(frontKeyLight);

const rimLight = new THREE.DirectionalLight(0xff5a9c, 1.70);
rimLight.position.set(-1.7, 0.85, 0.95);
scene.add(rimLight);

const underBounceLight = new THREE.PointLight(0xff8c66, 0.85, 3.5);
underBounceLight.position.set(0.0, -0.62, 0.85);
scene.add(underBounceLight);

const hemiLight = new THREE.HemisphereLight(0xf6cfe0, 0x240c1c, 0.56);
scene.add(hemiLight);

const pedestalGroup = new THREE.Group();
scene.add(pedestalGroup);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(8.8, 64),
  new THREE.MeshStandardMaterial({ color: 0x130811, roughness: 0.42, metalness: 0.35 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
pedestalGroup.add(floor);

const plinth = new THREE.Mesh(
  new THREE.CylinderGeometry(0.43, 0.48, 0.040, 64),
  new THREE.MeshStandardMaterial({ color: 0x1b0b18, roughness: 0.24, metalness: 0.48 })
);
plinth.position.y = -0.020;
plinth.receiveShadow = true;
pedestalGroup.add(plinth);

// Glowing Neon Rose-Magenta LED Ring around VIP Stage Plinth!
const plinthGlowRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.46, 0.0085, 16, 72),
  new THREE.MeshBasicMaterial({ color: 0xff4d8d })
);
plinthGlowRing.rotation.x = Math.PI / 2;
plinthGlowRing.position.y = -0.032;
pedestalGroup.add(plinthGlowRing);

const gridHelper = new THREE.PolarGridHelper(1.5, 12, 6, 64, 0x4f1c3a, 0x260d1d);
gridHelper.position.y = 0.002;
pedestalGroup.add(gridHelper);

// ---------------------------------------------------------------------------
// 3A. 3D Impact Spark & Birthday Confetti Particle System (Zero Per-Frame Alloc)
// ---------------------------------------------------------------------------
class ImpactSparkSystem {
  constructor(parentScene, maxCount = 240) {
    this.maxCount = maxCount;
    this.cursor = 0;

    // Soft glowing radial disc texture for crisp sparks & birthday confetti
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);

    this.positions = new Float32Array(maxCount * 3);
    this.velocities = new Float32Array(maxCount * 3);
    this.colors = new Float32Array(maxCount * 3);
    this.baseColors = new Float32Array(maxCount * 3);
    this.ages = new Float32Array(maxCount);
    this.lifetimes = new Float32Array(maxCount);
    this.isConfetti = new Uint8Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      this.positions[i * 3 + 1] = -99;
      this.lifetimes[i] = 0;
      this.ages[i] = 1;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);

    this.material = new THREE.PointsMaterial({
      size: 0.048,
      map: tex,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    parentScene.add(this.points);
    this._tmpColor = new THREE.Color();
    this._activeCount = 0;
  }

  burst(worldPos, worldNormal, hexColor = 0xff47a3, count = 24, speed = 1.4, confetti = false) {
    const confettiPalette = [0xffd43b, 0xff47a3, 0x48dbfb, 0xff922b, 0x69db7c, 0xffffff];
    const nx = worldNormal ? worldNormal.x : 0;
    const ny = worldNormal ? worldNormal.y : 1;
    const nz = worldNormal ? worldNormal.z : 0;

    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.maxCount;
      const i3 = idx * 3;

      this.positions[i3] = worldPos.x + (Math.random() - 0.5) * 0.03;
      this.positions[i3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.03;
      this.positions[i3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.03;

      const spread = confetti ? 1.35 : 0.95;
      const spd = speed * (0.45 + Math.random() * 0.85);
      this.velocities[i3] = (nx * 0.85 + (Math.random() - 0.5) * spread * 1.6) * spd;
      this.velocities[i3 + 1] = (ny * 0.75 + (confetti ? 0.85 : 0.35) + (Math.random() - 0.35) * spread) * spd;
      this.velocities[i3 + 2] = (nz * 0.85 + (Math.random() - 0.5) * spread * 1.6) * spd;

      const colHex = confetti ? confettiPalette[i % confettiPalette.length] : hexColor;
      this._tmpColor.setHex(colHex);
      this.baseColors[i3] = this._tmpColor.r;
      this.baseColors[i3 + 1] = this._tmpColor.g;
      this.baseColors[i3 + 2] = this._tmpColor.b;
      this.colors[i3] = this._tmpColor.r;
      this.colors[i3 + 1] = this._tmpColor.g;
      this.colors[i3 + 2] = this._tmpColor.b;

      this.ages[idx] = 0;
      this.lifetimes[idx] = confetti ? 0.95 + Math.random() * 0.75 : 0.38 + Math.random() * 0.34;
      this.isConfetti[idx] = confetti ? 1 : 0;
    }
    this._activeCount = this.maxCount;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  fountain(count = 56) {
    this.burst(new THREE.Vector3(0, -0.35, 0.25), new THREE.Vector3(0, 1, 0.25), 0xffd43b, count, 1.85, true);
  }

  step(dt) {
    if (this._activeCount <= 0) return;
    let alive = 0;
    for (let i = 0; i < this.maxCount; i++) {
      const life = this.lifetimes[i];
      if (life <= 0) continue;
      this.ages[i] += dt;
      if (this.ages[i] >= life) {
        this.lifetimes[i] = 0;
        this.positions[i * 3 + 1] = -99;
        this.colors[i * 3] = 0;
        this.colors[i * 3 + 1] = 0;
        this.colors[i * 3 + 2] = 0;
        continue;
      }
      alive++;
      const i3 = i * 3;
      const drag = this.isConfetti[i] ? Math.exp(-dt * 2.1) : Math.exp(-dt * 3.8);
      const grav = this.isConfetti[i] ? 1.55 : 2.35;
      this.velocities[i3] *= drag;
      this.velocities[i3 + 1] = this.velocities[i3 + 1] * drag - grav * dt;
      this.velocities[i3 + 2] *= drag;

      this.positions[i3] += this.velocities[i3] * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;

      const u = 1.0 - this.ages[i] / life;
      const fade = u * u;
      this.colors[i3] = this.baseColors[i3] * fade;
      this.colors[i3 + 1] = this.baseColors[i3 + 1] * fade;
      this.colors[i3 + 2] = this.baseColors[i3 + 2] * fade;
    }
    this._activeCount = alive;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}

const impactSparks = new ImpactSparkSystem(scene, 240);
const implementRig = new VirtualImplementRig(scene, 'whip');

// Tactile camera micro-shake state (applied & restored cleanly around render!)
let cameraShakeAmp = 0;
let cameraShakePhase = 0;
let feverLightingActive = false;
function triggerCameraShake(amp = 0.016) {
  cameraShakeAmp = Math.min(0.036, Math.max(cameraShakeAmp, amp));
}

// ---------------------------------------------------------------------------
// 3A-2. 3D Background Club LED "SPANKO'S HALL OF FAME" Backdrop (Dancing Mode!)
// ---------------------------------------------------------------------------
class StageHallOfFameBackdrop {
  constructor(parentScene) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1600;
    this.canvas.height = 900;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);

    // 16:9 widescreen club stage backdrop plane (scaled dynamically to camera FOV behind dancer)
    this.geo = new THREE.PlaneGeometry(16 / 9, 1.0);
    this.mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.visible = false;
    // Draw AFTER distant transparent Berghain silhouettes (renderOrder 0) while still respecting
    // the opaque 3D dancing figure's depth buffer so the dancer always stands cleanly IN FRONT!
    this.mesh.renderOrder = 2;
    parentScene.add(this.mesh);

    this.alpha = 0;
    this._dir = new THREE.Vector3();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  redraw(game) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Soft translucent center club halo behind the dancing figure (transparent edges!)
    const halo = ctx.createRadialGradient(W * 0.5, H * 0.52, 40, W * 0.5, H * 0.52, 460);
    halo.addColorStop(0.0, 'rgba(255, 71, 163, 0.22)');
    halo.addColorStop(0.45, 'rgba(130, 24, 92, 0.14)');
    halo.addColorStop(1.0, 'rgba(16, 6, 18, 0.0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // Subtle glowing concentric club rings behind dancer's silhouette
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.16)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.52, 230, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 71, 163, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.52, 295, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // --- TOP MARQUEE HEADER (Clear above dancer's head!) ---
    ctx.save();
    const hdrW = 940;
    const hdrH = 104;
    const hdrX = (W - hdrW) * 0.5;
    const hdrY = 26;
    this._roundRect(ctx, hdrX, hdrY, hdrW, hdrH, 24);
    const hdrBg = ctx.createLinearGradient(hdrX, hdrY, hdrX + hdrW, hdrY + hdrH);
    hdrBg.addColorStop(0, 'rgba(32, 10, 32, 0.84)');
    hdrBg.addColorStop(0.5, 'rgba(54, 14, 44, 0.88)');
    hdrBg.addColorStop(1, 'rgba(32, 10, 32, 0.84)');
    ctx.fillStyle = hdrBg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.72)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '800 18px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#ff77aa';
    ctx.fillText('💋  THE SPANKORIUM  ·  LIVE CLUB LEADERBOARD  💋', W * 0.5, hdrY + 32);

    ctx.font = '900 46px system-ui, -apple-system, Segoe UI, sans-serif';
    const titleGrad = ctx.createLinearGradient(W * 0.5 - 320, 0, W * 0.5 + 320, 0);
    titleGrad.addColorStop(0, '#fff4cc');
    titleGrad.addColorStop(0.5, '#ffd43b');
    titleGrad.addColorStop(1, '#ff77aa');
    ctx.fillStyle = titleGrad;
    ctx.shadowColor = 'rgba(255, 212, 59, 0.55)';
    ctx.shadowBlur = 20;
    ctx.fillText("🏆 SPANKO'S HALL OF FAME", W * 0.5, hdrY + 84);
    ctx.restore();

    const board = game?.leaderboard || [];
    const sup = game?.getPartySuperlatives ? game.getPartySuperlatives() : {};
    const st = game?.partyStats || {};

    // --- LEFT WING: TOP-3 VIP PODIUM (x: 34 .. 514, completely clear of center dancer!) ---
    const lwX = 34;
    const lwY = 148;
    const lwW = 480;
    const lwH = 672;
    ctx.save();
    this._roundRect(ctx, lwX, lwY, lwW, lwH, 26);
    const wingBgL = ctx.createLinearGradient(lwX, lwY, lwX, lwY + lwH);
    wingBgL.addColorStop(0, 'rgba(28, 10, 28, 0.88)');
    wingBgL.addColorStop(1, 'rgba(14, 6, 18, 0.92)');
    ctx.fillStyle = wingBgL;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.50)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '900 22px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#ffd43b';
    ctx.fillText('👑 VIP PODIUM', lwX + 26, lwY + 40);

    const podiumStyles = [
      { medal: '👑 #1', border: 'rgba(255,212,59,0.90)', bg: 'rgba(84,42,20,0.74)', tagCol: '#ffd43b', scoreCol: '#ffffff', h: 186 },
      { medal: '🥈 #2', border: 'rgba(188,208,236,0.65)', bg: 'rgba(42,50,74,0.64)', tagCol: '#e9f1ff', scoreCol: '#ff99c2', h: 154 },
      { medal: '🥉 #3', border: 'rgba(236,138,128,0.65)', bg: 'rgba(68,28,42,0.64)', tagCol: '#ffd8d0', scoreCol: '#ff99c2', h: 154 },
    ];

    let curY = lwY + 58;
    for (let i = 0; i < 3; i++) {
      const ps = podiumStyles[i];
      const row = board[i];
      this._roundRect(ctx, lwX + 20, curY, lwW - 40, ps.h, 18);
      ctx.fillStyle = ps.bg;
      ctx.fill();
      ctx.lineWidth = i === 0 ? 2.8 : 1.8;
      ctx.strokeStyle = ps.border;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = `900 ${i === 0 ? 24 : 20}px ui-monospace, SFMono-Regular, Consolas, monospace`;
      ctx.fillStyle = i === 0 ? '#ffd43b' : '#d8c4d8';
      ctx.fillText(ps.medal, lwX + 38, curY + 36);

      if (row) {
        // Grade pill top-right
        ctx.textAlign = 'right';
        ctx.font = '800 17px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = i === 0 ? '#ffd43b' : '#ff8ec2';
        ctx.fillText(`${row.grade || 'C'} · ${row.title || 'GUEST'}`, lwX + lwW - 38, curY + 34);

        // Big 3-letter arcade tag + score
        ctx.textAlign = 'left';
        ctx.font = `900 ${i === 0 ? 60 : 48}px ui-monospace, SFMono-Regular, Consolas, monospace`;
        ctx.fillStyle = ps.tagCol;
        ctx.fillText(row.initials || 'SPK', lwX + 38, curY + (i === 0 ? 110 : 94));

        ctx.textAlign = 'right';
        ctx.font = `900 ${i === 0 ? 42 : 34}px ui-monospace, SFMono-Regular, Consolas, monospace`;
        ctx.fillStyle = ps.scoreCol;
        ctx.fillText(`${Number(row.score || 0).toLocaleString()}`, lwX + lwW - 38, curY + (i === 0 ? 106 : 92));

        // Challenger & combo subline
        ctx.textAlign = 'left';
        ctx.font = '700 17px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillStyle = 'rgba(246, 224, 238, 0.88)';
        ctx.fillText(
          `${row.modelLabel || 'Studio'}  ·  ×${row.bestCombo || 0} combo  ·  ✨${row.panacheCount || 0}`,
          lwX + 38,
          curY + ps.h - 22
        );
      } else {
        ctx.textAlign = 'center';
        ctx.font = '800 26px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.fillText('OPEN SLOT — PLAY TO CLAIM!', lwX + lwW * 0.5, curY + ps.h * 0.58);
      }
      curY += ps.h + 14;
    }

    // Footer tip inside left wing
    ctx.textAlign = 'center';
    ctx.font = '800 16px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#ff77aa';
    ctx.fillText('PRESS [L] FOR FULL BOARD  ·  CLICK TO PLAY!', lwX + lwW * 0.5, lwY + lwH - 26);
    ctx.restore();

    // --- RIGHT WING: TONIGHT'S SUPERLATIVES + #4-#6 + PARTY TOTALS (x: 1086 .. 1566) ---
    const rwX = W - 514;
    const rwY = 148;
    const rwW = 480;
    const rwH = 672;
    ctx.save();
    this._roundRect(ctx, rwX, rwY, rwW, rwH, 26);
    const wingBgR = ctx.createLinearGradient(rwX, rwY, rwX, rwY + rwH);
    wingBgR.addColorStop(0, 'rgba(28, 10, 28, 0.88)');
    wingBgR.addColorStop(1, 'rgba(14, 6, 18, 0.92)');
    ctx.fillStyle = wingBgR;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 71, 163, 0.52)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '900 22px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#ff77aa';
    ctx.fillText("⚡ TONIGHT'S SUPERLATIVES", rwX + 26, rwY + 40);

    const awards = [
      { label: '⚡ MOST PANACHE', data: sup.mostPanache, col: '#ffd43b' },
      { label: '🔥 LONGEST COMBO', data: sup.longestCombo, col: '#ff922b' },
      { label: '🚨 BIGGEST MENACE', data: sup.biggestMenace, col: '#ff4d6d' },
      { label: '💥 HARDEST WALLOP', data: sup.hardestWallop, col: '#48dbfb' },
    ];

    const cardW = (rwW - 56) * 0.5;
    const cardH = 104;
    awards.forEach((a, idx) => {
      const col = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      const ax = rwX + 20 + col * (cardW + 16);
      const ay = rwY + 62 + rowIdx * (cardH + 14);
      this._roundRect(ctx, ax, ay, cardW, cardH, 15);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = '800 14px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = a.col;
      ctx.fillText(a.label, ax + 14, ay + 28);

      ctx.font = '900 32px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#ffd43b';
      ctx.fillText(a.data?.initials || '---', ax + 14, ay + 74);

      ctx.textAlign = 'right';
      ctx.font = '800 22px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(a.data?.value || '—', ax + cardW - 14, ay + 72);
    });

    // Challengers #4 - #6 list
    const listY = rwY + 312;
    ctx.textAlign = 'left';
    ctx.font = '900 20px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#ffd43b';
    ctx.fillText('🔥 CHASING THE PODIUM', rwX + 26, listY);

    const rest = board.slice(3, 7);
    if (!rest.length) {
      this._roundRect(ctx, rwX + 20, listY + 18, rwW - 40, 140, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = '700 20px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillStyle = 'rgba(255,230,242,0.72)';
      ctx.fillText('Step up & slap the dough', rwX + rwW * 0.5, listY + 78);
      ctx.fillText('to claim a spot in the Hall of Fame!', rwX + rwW * 0.5, listY + 110);
    } else {
      rest.forEach((r, idx) => {
        const ry = listY + 18 + idx * 54;
        this._roundRect(ctx, rwX + 20, ry, rwW - 40, 46, 12);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.font = '800 20px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = '#c8a6c8';
        ctx.fillText(`#${idx + 4}`, rwX + 34, ry + 30);
        ctx.fillStyle = '#ffd43b';
        ctx.fillText(r.initials || 'SPK', rwX + 82, ry + 30);
        ctx.font = '700 16px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillStyle = 'rgba(240,220,235,0.78)';
        ctx.fillText(`${r.grade || 'C'} · ×${r.bestCombo || 0}`, rwX + 152, ry + 29);
        ctx.textAlign = 'right';
        ctx.font = '900 22px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(Number(r.score || 0).toLocaleString(), rwX + rwW - 34, ry + 30);
      });
    }

    // Bottom Party Totals Strip inside Right Wing
    const stY = rwY + rwH - 134;
    this._roundRect(ctx, rwX + 20, stY, rwW - 40, 110, 18);
    ctx.fillStyle = 'rgba(255, 71, 133, 0.14)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 71, 133, 0.42)';
    ctx.stroke();

    const totals = [
      { lbl: 'SPANKS', val: Number(st.totalSpanks || 0).toLocaleString() },
      { lbl: '♂ / ♀', val: `${Number(st.guysSpanked || 0)}/${Number(st.gyalsSpanked || 0)}` },
      { lbl: 'ROUNDS', val: String(Number(st.totalRounds || 0)) },
      { lbl: 'PEAK', val: `${Math.round(st.peakDispMm || 0)}mm` },
    ];
    const colW = (rwW - 40) / 4;
    totals.forEach((t, idx) => {
      const cx = rwX + 20 + colW * (idx + 0.5);
      ctx.textAlign = 'center';
      ctx.font = '800 14px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#ff9ec2';
      ctx.fillText(t.lbl, cx, stY + 38);
      ctx.font = '900 26px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t.val, cx, stY + 80);
    });
    ctx.restore();

    this.texture.needsUpdate = true;
  }

  update(dt, active, beatPulse) {
    const targetAlpha = active ? 0.96 : 0.0;
    this.alpha += (targetAlpha - this.alpha) * Math.min(1, dt * 4.5);
    if (this.alpha < 0.01) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.mat.opacity = this.alpha * (0.92 + beatPulse * 0.08);

    // Position the 3D LED Hall of Fame Wall directly BEHIND the dancing figure relative to camera!
    this._dir.subVectors(controls.target, camera.position);
    const camDist = this._dir.length();
    this._dir.y = 0;
    if (this._dir.lengthSq() < 1e-5) this._dir.set(0, 0, -1);
    else this._dir.normalize();

    const backOffset = 2.15;
    const totalDist = camDist + backOffset;
    const visH = 2 * totalDist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const visW = visH * camera.aspect;
    const scaleH = Math.min(visH * 0.82, (visW * 0.95) / (16 / 9));

    // Keep the bottom of the 3D LED stage wall safely above the studio floor (-0.88)!
    const floorSafeY = pedestalGroup.position.y + scaleH * 0.5 + 0.04;
    const wallY = Math.max(controls.target.y + 0.03, floorSafeY);

    this.mesh.position.set(
      controls.target.x + this._dir.x * backOffset,
      wallY,
      controls.target.z + this._dir.z * backOffset
    );
    // Face directly toward the camera (with vertical alignment so text stays crisp & upright!)
    this.mesh.lookAt(camera.position.x, this.mesh.position.y, camera.position.z);
    this.mesh.scale.set(scaleH, scaleH, 1);
  }
}

const stageHofBackdrop = new StageHallOfFameBackdrop(scene);

// ---------------------------------------------------------------------------
// 3B. Distant Berghain Horizon Silhouettes (Velvet Burgundy & Purple Clubbers!)
// ---------------------------------------------------------------------------
function createClubberSilhouetteTexture(variant, fillHex, rimHex) {
  const w = 160;
  const h = 280;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Helper to draw smooth organic limb/torso capsules
  const limb = (x1, y1, x2, y2, r1, r2 = r1) => {
    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.lineWidth = (r1 + r2);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  // Draw backlit velvet rim glow first, then rich burgundy/purple silhouette body!
  const drawBody = (color, blurPx, scalePad = 0) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = blurPx;

    const cx = w * 0.5;
    // Slight head tilt / pose variations (5 iconic Berlin club archetypes!)
    const headX = cx + (variant === 1 ? -4 : variant === 3 ? 5 : 0);
    const headY = 42 + (variant === 2 ? 4 : 0);

    // Head + stylish hair/shaved/hooded contour
    ctx.beginPath();
    ctx.ellipse(headX, headY, 15 + scalePad, 18 + scalePad, 0, 0, Math.PI * 2);
    ctx.fill();

    // Neck
    limb(headX, headY + 14, cx, 72, 7 + scalePad * 0.5);

    // Torso / Shoulders / Hips (tailored per archetype: broad harness guy, trenchcoat raver, diva, etc.)
    const shW = variant === 0 ? 31 : variant === 2 ? 34 : variant === 4 ? 26 : 29;
    const waistW = variant === 4 ? 14 : variant === 1 ? 16 : 20;
    const hipW = variant === 4 ? 25 : variant === 3 ? 28 : 22;

    ctx.beginPath();
    ctx.moveTo(cx - shW - scalePad, 78);
    ctx.quadraticCurveTo(cx, 66 - scalePad, cx + shW + scalePad, 78);
    ctx.quadraticCurveTo(cx + waistW + scalePad, 122, cx + hipW + scalePad, 156);
    if (variant === 2) {
      // Long dark Berlin industrial trenchcoat flared hem!
      ctx.lineTo(cx + 34 + scalePad, 232);
      ctx.lineTo(cx - 34 - scalePad, 232);
      ctx.lineTo(cx - hipW - scalePad, 156);
    } else {
      ctx.lineTo(cx - hipW - scalePad, 156);
    }
    ctx.quadraticCurveTo(cx - waistW - scalePad, 122, cx - shW - scalePad, 78);
    ctx.closePath();
    ctx.fill();

    // Arms (distinct Berghain trance / techno dance poses!)
    if (variant === 0) {
      // Both arms raised high in 4 AM techno euphoria
      limb(cx - shW + 3, 82, cx - 48, 52, 7.5 + scalePad * 0.4);
      limb(cx - 48, 52, cx - 38, 18, 6 + scalePad * 0.4);
      limb(cx + shW - 3, 82, cx + 50, 48, 7.5 + scalePad * 0.4);
      limb(cx + 50, 48, cx + 36, 15, 6 + scalePad * 0.4);
    } else if (variant === 1) {
      // One arm raised fist-pumping, other on hip
      limb(cx - shW + 2, 82, cx - 44, 118, 7 + scalePad * 0.4);
      limb(cx - 44, 118, cx - 22, 144, 6 + scalePad * 0.4);
      limb(cx + shW - 2, 82, cx + 48, 46, 7.5 + scalePad * 0.4);
      limb(cx + 48, 46, cx + 56, 16, 6 + scalePad * 0.4);
    } else if (variant === 2) {
      // Cool brooding trenchcoat techno head-nodder (hands tucked/crossed low)
      limb(cx - shW + 2, 84, cx - 42, 132, 8 + scalePad * 0.4);
      limb(cx - 42, 132, cx - 26, 162, 7 + scalePad * 0.4);
      limb(cx + shW - 2, 84, cx + 44, 128, 8 + scalePad * 0.4);
      limb(cx + 44, 128, cx + 24, 154, 7 + scalePad * 0.4);
    } else if (variant === 3) {
      // Wide hypnotic shoulder-roll / rave sway
      limb(cx - shW + 2, 82, cx - 56, 98, 7 + scalePad * 0.4);
      limb(cx - 56, 98, cx - 44, 66, 6 + scalePad * 0.4);
      limb(cx + shW - 2, 82, cx + 54, 104, 7 + scalePad * 0.4);
      limb(cx + 54, 104, cx + 46, 134, 6 + scalePad * 0.4);
    } else {
      // Sleek Berlin club diva (hands behind head / voguing silhouette!)
      limb(cx - shW + 2, 80, cx - 46, 56, 6.5 + scalePad * 0.4);
      limb(cx - 46, 56, cx - 14, 38, 5.5 + scalePad * 0.4);
      limb(cx + shW - 2, 80, cx + 48, 60, 6.5 + scalePad * 0.4);
      limb(cx + 48, 60, cx + 16, 40, 5.5 + scalePad * 0.4);
    }

    // Legs / Platform boots stance
    const stance = variant === 3 ? 22 : variant === 0 ? 18 : 14;
    limb(cx - 12, 152, cx - stance - 4, 212, 10 + scalePad * 0.4, 8);
    limb(cx - stance - 4, 212, cx - stance - 2, 272, 8 + scalePad * 0.4, 6);
    limb(cx + 12, 152, cx + stance + 4, 212, 10 + scalePad * 0.4, 8);
    limb(cx + stance + 4, 212, cx + stance + 2, 272, 8 + scalePad * 0.4, 6);

    ctx.restore();
  };

  // Soft velvet backlit aura rim + deep velvet burgundy/purple core
  drawBody(rimHex, 14, 2.2);
  drawBody(fillHex, 2, 0);

  // Fade bottom ankles gently into floor mist
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0.0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.84, 'rgba(255,255,255,0.92)');
  fade.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBerghainHorizonCrowd() {
  const group = new THREE.Group();
  const dancers = [];
  const beams = [];

  // Rich velvet burgundy, plum-crimson & deep aubergine purple palettes
  const palettes = [
    { fill: '#3d0821', rim: '#b82564' }, // velvet burgundy + crimson rim
    { fill: '#2a0838', rim: '#8f2bc4' }, // deep aubergine + purple rim
    { fill: '#4c0b29', rim: '#d43375' }, // lush wine burgundy + rose rim
    { fill: '#220630', rim: '#7428b5' }, // dark violet + ultraviolet rim
    { fill: '#380928', rim: '#c42e88' }, // plum velvet + magenta rim
  ];

  const textures = palettes.map((p, idx) => createClubberSilhouetteTexture(idx, p.fill, p.rim));
  const planeGeo = new THREE.PlaneGeometry(1.15, 2.02);

  // 28 distant dancers forming a moody 360-degree Berghain horizon ring!
  const count = 28;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (Math.sin(i * 12.7) * 0.08);
    const radius = 4.35 + ((i * 37) % 10) * 0.22; // staggered 4.35m..6.35m depth parallax!
    const tex = textures[i % textures.length];

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.72 + ((i * 19) % 5) * 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });

    const mesh = new THREE.Mesh(planeGeo, mat);
    const scaleH = 0.90 + ((i * 23) % 7) * 0.045;
    mesh.scale.set(scaleH, scaleH, 1);

    const baseY = (2.02 * scaleH) * 0.5 - 0.05;
    mesh.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
    mesh.lookAt(0, baseY, 0);
    group.add(mesh);

    dancers.push({
      mesh,
      mat,
      baseY,
      baseOpacity: mat.opacity,
      phase: (i * 1.37) % (Math.PI * 2),
      swayAmp: 0.035 + ((i * 11) % 4) * 0.015,
      bounceAmp: 0.045 + ((i * 17) % 5) * 0.012,
      doubleTime: i % 5 === 0,
    });
  }

  // Sweeping smoky burgundy & purple club haze light shafts behind the horizon silhouettes
  const beamCanvas = document.createElement('canvas');
  beamCanvas.width = 64;
  beamCanvas.height = 256;
  const bCtx = beamCanvas.getContext('2d');
  const bGrad = bCtx.createLinearGradient(0, 0, 0, 256);
  bGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  bGrad.addColorStop(0.25, 'rgba(255,255,255,0.22)');
  bGrad.addColorStop(0.85, 'rgba(255,255,255,0.06)');
  bGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  bCtx.fillStyle = bGrad;
  bCtx.beginPath();
  bCtx.moveTo(26, 0);
  bCtx.lineTo(38, 0);
  bCtx.lineTo(64, 256);
  bCtx.lineTo(0, 256);
  bCtx.closePath();
  bCtx.fill();
  const beamTex = new THREE.CanvasTexture(beamCanvas);
  const beamGeo = new THREE.PlaneGeometry(2.4, 5.2);
  const beamColors = [0x9c1854, 0x6b1aa8, 0xb81f62, 0x5c1899, 0x8a1548, 0x7a1db8];

  for (let b = 0; b < 6; b++) {
    const ang = (b / 6) * Math.PI * 2 + 0.25;
    const rad = 6.6;
    const mat = new THREE.MeshBasicMaterial({
      map: beamTex,
      color: beamColors[b],
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(beamGeo, mat);
    mesh.position.set(Math.cos(ang) * rad, 2.1, Math.sin(ang) * rad);
    mesh.lookAt(0, 2.1, 0);
    group.add(mesh);
    beams.push({ mesh, mat, baseAngle: ang, speed: 0.18 + (b % 3) * 0.08, phase: b * 1.1 });
  }

  return { group, dancers, beams };
}

const berghainCrowd = createBerghainHorizonCrowd();
pedestalGroup.add(berghainCrowd.group);

function animateBerghainCrowd(clockSec) {
  const bpm = partyMusic.getCurrentBpm();
  const beatRad = clockSec * (bpm / 60) * Math.PI * 2;
  const beatPulse = partyMusic.getBeatPulse();
  const hype = attract.active || partyGame.feverTimer > 0 ? 1.35 : 1.0;

  for (let i = 0; i < berghainCrowd.dancers.length; i++) {
    const d = berghainCrowd.dancers[i];
    const mult = d.doubleTime ? 1.0 : 0.5;
    // Hypnotic 4-on-the-floor Berlin knee-bend bounce + side-to-side trance sway!
    const bounce = Math.abs(Math.sin(beatRad * 0.5 + d.phase * 0.25)) * d.bounceAmp * hype;
    d.mesh.position.y = d.baseY + bounce;
    d.mesh.rotation.z = Math.sin(beatRad * 0.25 * mult + d.phase) * d.swayAmp * hype;
    d.mat.opacity = Math.min(0.95, d.baseOpacity * (0.86 + beatPulse * 0.26 * hype));
  }

  for (let i = 0; i < berghainCrowd.beams.length; i++) {
    const b = berghainCrowd.beams[i];
    b.mesh.rotation.z = Math.sin(clockSec * b.speed + b.phase) * 0.38;
    b.mat.opacity = (0.16 + beatPulse * 0.16) * hype;
  }
}

// ---------------------------------------------------------------------------
// 4. State, Party Game, Music Sequencer & Custom Skin Shader (with Red Cross Hazard!)
// ---------------------------------------------------------------------------
const audio = new TactileAudio();
const partyMusic = new SpankelPartyMusic();
const partyGame = new SpankelPartyGame();

// Synchronously unlock both Web Audio engines on ANY first user gesture so Chrome never stays suspended!
function unlockAudioEngines() {
  try { audio.unlock(); } catch {}
  try { partyMusic.unlock(); } catch {}
  if (attract.active && !partyMusic.muted && !partyMusic.playing) {
    try {
      partyMusic.start();
      syncMusicButtons();
    } catch {}
  }
}
window.addEventListener('pointerdown', unlockAudioEngines, { capture: true, passive: true });
window.addEventListener('keydown', unlockAudioEngines, { capture: true, passive: true });
const meshCache = new Map();

const state = {
  modelId: 'aria',
  bottomShapeId: 'round',
  bottomScale: 1.0,
  underwearId: 'cheeky',
  underwearColor: 'noir',
  showTop: true,
  tool: 'slap',
  vizMode: 0,
  walkActive: false,
  shakeActive: false,
  turntable: false,
  hopTimer: -1,
  squeezeHeld: false,
  squeezeLevel: 0,
  isInteracting: false,
  grabLocalOrigin: null,
  lastPointerX: 0,
  lastPointerY: 0,
  lastPointerTime: 0,
  lastHoverX: 0,
  lastHoverY: 0,
  lastHoverTime: 0,
  approachSpeedPx: 0,
  lastSwipeHitTime: 0,
  cameraLerp: null,
  newestEntryId: null,
};

const shaderUniforms = {
  uBlushMap: { value: null },
  uVizMode: { value: 0 },
  uHeightScale: { value: 1.0 },
  uSkinBase: { value: new THREE.Color(BODY_MODELS.aria.skinBase) },
  uSkinShadow: { value: new THREE.Color(BODY_MODELS.aria.skinShadow) },
  uBlushColor: { value: new THREE.Color(BODY_MODELS.aria.blushColor) },
  uTargetCenter: { value: new THREE.Vector3(0, -10, 0) },
  uTargetRadius: { value: 0.06 },
  uTargetPulse: { value: 0.0 },
  uTargetColor: { value: new THREE.Color(0xffa94d) },
  uHazardCenter: { value: new THREE.Vector3(0, -10, 0) },
  uHazardRadius: { value: 0.056 },
  uHazardPulse: { value: 0.0 },
};

const skinMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  roughness: 0.37,
  metalness: 0.0,
  sheen: 0.58,
  sheenRoughness: 0.48,
  sheenColor: new THREE.Color(0xffd2dc),
  clearcoat: 0.24,
  clearcoatRoughness: 0.38,
  bumpMap: createSkinGrainTexture(),
  bumpScale: 0.00042,
});

skinMaterial.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, shaderUniforms);

  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute vec2 aGridUV;
      attribute float aGridMask;
      attribute float aCompliance;
      attribute float aStrain;
      attribute float aAO;
      attribute vec3 aRestPos;
      varying vec2 vGridUV;
      varying float vGridMask;
      varying float vCompliance;
      varying float vStrain;
      varying float vAO;
      varying vec3 vRestPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vGridUV = aGridUV;
      vGridMask = aGridMask;
      vCompliance = aCompliance;
      vStrain = aStrain;
      vAO = aAO;
      vRestPos = aRestPos;
      vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform sampler2D uBlushMap;
      uniform float uVizMode;
      uniform float uHeightScale;
      uniform vec3 uSkinBase;
      uniform vec3 uSkinShadow;
      uniform vec3 uBlushColor;
      uniform vec3 uTargetCenter;
      uniform float uTargetRadius;
      uniform float uTargetPulse;
      uniform vec3 uTargetColor;
      uniform vec3 uHazardCenter;
      uniform float uHazardRadius;
      uniform float uHazardPulse;
      varying vec2 vGridUV;
      varying float vGridMask;
      varying float vCompliance;
      varying float vStrain;
      varying float vAO;
      varying vec3 vRestPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      vec3 strainColorRamp(float t) {
        float x = clamp(t, 0.0, 1.0);
        vec3 c0 = vec3(0.08, 0.11, 0.22);
        vec3 c1 = vec3(0.09, 0.46, 0.65);
        vec3 c2 = vec3(0.95, 0.68, 0.18);
        vec3 c3 = vec3(0.99, 0.27, 0.22);
        vec3 c4 = vec3(1.00, 0.94, 0.80);
        if (x < 0.28) return mix(c0, c1, x / 0.28);
        if (x < 0.58) return mix(c1, c2, (x - 0.28) / 0.30);
        if (x < 0.85) return mix(c2, c3, (x - 0.58) / 0.27);
        return mix(c3, c4, (x - 0.85) / 0.15);
      }

      vec3 complianceColorRamp(float t) {
        float x = clamp(t, 0.0, 1.0);
        vec3 bone = vec3(0.16, 0.19, 0.26);
        vec3 mid  = vec3(0.20, 0.66, 0.74);
        vec3 soft = vec3(0.96, 0.54, 0.39);
        return x < 0.45 ? mix(bone, mid, x / 0.45) : mix(mid, soft, (x - 0.45) / 0.55);
      }`
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec4 blushSample = texture2D(uBlushMap, vGridUV);
      float erythema = blushSample.r * vGridMask;
      float indentWarmth = clamp(vStrain * 0.65, 0.0, 0.42) * vGridMask;

      float occ = clamp(1.0 - vAO, 0.0, 1.0);
      vec3 deepCrevice = uSkinShadow * vec3(0.86, 0.68, 0.64);
      vec3 skinCol = mix(uSkinBase, deepCrevice, smoothstep(0.04, 0.72, occ) * 0.76);
      skinCol = mix(skinCol, mix(uSkinBase, uBlushColor, 0.22), vCompliance * 0.14);
      skinCol = mix(skinCol, mix(uSkinBase, uBlushColor, 0.74), clamp(erythema * 0.85 + indentWarmth * 0.25, 0.0, 0.82));

      // Matching high-contrast dark-rimmed pigment on skin too (pops cleanly on light ivory skin!)
      if (uVizMode < 0.5 && uTargetPulse > 0.01) {
        float distT = length(vRestPos - uTargetCenter);
        float outerDark = exp(-pow((distT - uTargetRadius * 0.92) / 0.009, 2.0));
        float ringMask = exp(-pow((distT - uTargetRadius * 0.80) / 0.0085, 2.0));
        float coreFill = smoothstep(uTargetRadius * 0.78, uTargetRadius * 0.18, distT) * 0.45;
        skinCol = mix(skinCol, vec3(0.04, 0.05, 0.08), clamp(outerDark * 0.72, 0.0, 0.78));
        skinCol = mix(skinCol, uTargetColor, clamp(coreFill + ringMask * 0.92, 0.0, 0.95));
      }
      if (uVizMode < 0.5 && uHazardPulse > 0.01) {
        vec3 dh = vRestPos - uHazardCenter;
        float distH = length(dh);
        if (distH < uHazardRadius * 1.45) {
          float ringDark = exp(-pow((distH - uHazardRadius * 0.96) / 0.009, 2.0));
          float ringH = exp(-pow((distH - uHazardRadius * 0.84) / 0.008, 2.0));
          float diag1 = abs(dh.x - dh.y) * 0.7071;
          float diag2 = abs(dh.x + dh.y) * 0.7071;
          float crossMask = smoothstep(uHazardRadius * 0.74, uHazardRadius * 0.56, length(dh.xy));
          float crossDark = max(exp(-pow(diag1 / 0.012, 2.0)), exp(-pow(diag2 / 0.012, 2.0))) * crossMask;
          float crossBar = max(exp(-pow(diag1 / 0.0072, 2.0)), exp(-pow(diag2 / 0.0072, 2.0))) * crossMask;
          float fillMask = smoothstep(uHazardRadius * 0.86, uHazardRadius * 0.25, distH) * 0.45;
          skinCol = mix(skinCol, vec3(0.05, 0.01, 0.02), clamp((ringDark + crossDark) * 0.85, 0.0, 0.90));
          skinCol = mix(skinCol, vec3(0.98, 0.08, 0.14), clamp(fillMask + ringH * 0.95 + crossBar * 0.98, 0.0, 0.98));
        }
      }

      if (uVizMode < 0.5) {
        diffuseColor.rgb *= skinCol;
      } else if (uVizMode < 1.5) {
        diffuseColor.rgb *= strainColorRamp(vStrain * 1.15);
      } else if (uVizMode < 2.5) {
        diffuseColor.rgb *= complianceColorRamp(vCompliance);
      } else {
        diffuseColor.rgb *= mix(vec3(0.14, 0.17, 0.24), vec3(0.26, 0.32, 0.44), vCompliance);
      }`
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      if (uTargetPulse > 0.01) {
        float distT = length(vRestPos - uTargetCenter);
        float coreGlow = exp(-pow(distT / max(0.01, uTargetRadius * 0.80), 2.0));
        float ring = exp(-pow((distT - uTargetRadius * 0.80) / 0.0085, 2.0));
        totalEmissiveRadiance += uTargetColor * (coreGlow * 0.52 + ring * 1.32) * uTargetPulse;
      }
      if (uHazardPulse > 0.01) {
        vec3 dh = vRestPos - uHazardCenter;
        float distH = length(dh);
        if (distH < uHazardRadius * 1.45) {
          float ringH = exp(-pow((distH - uHazardRadius * 0.84) / 0.0075, 2.0));
          float diag1 = abs(dh.x - dh.y) * 0.7071;
          float diag2 = abs(dh.x + dh.y) * 0.7071;
          float crossMask = smoothstep(uHazardRadius * 0.72, uHazardRadius * 0.56, length(dh.xy));
          float crossBar = max(exp(-pow(diag1 / 0.0068, 2.0)), exp(-pow(diag2 / 0.0068, 2.0))) * crossMask;
          float innerTint = exp(-pow(distH / max(0.01, uHazardRadius * 0.85), 2.0)) * 0.38;
          totalEmissiveRadiance += vec3(1.0, 0.12, 0.16) * (ringH * 1.48 + crossBar * 1.90 + innerTint) * uHazardPulse;
        }
      }`
    )
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      if (uVizMode < 0.5) {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 Lkey = normalize(vec3(1.6, 1.9, 2.0));
        float ndl = dot(N, Lkey);
        float terminator = exp(-pow((ndl + 0.08) / 0.38, 2.0)) * vAO;
        vec3 sssTint = vec3(0.95, 0.36, 0.24) * uSkinBase;
        reflectedLight.directDiffuse += sssTint * terminator * 0.24;

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        reflectedLight.indirectDiffuse += vec3(0.96, 0.84, 0.78) * fresnel * vAO * 0.11;
      }`
    );
};

// Model root & helpers
const modelGroup = new THREE.Group();
scene.add(modelGroup);

const wireMat = new THREE.MeshBasicMaterial({
  color: 0x7bc6ff,
  wireframe: true,
  transparent: true,
  opacity: 0.24,
});
const debugGroup = new THREE.Group();
debugGroup.visible = false;
modelGroup.add(debugGroup);

const lobeSphereGeo = new THREE.SphereGeometry(0.026, 20, 16);
const lobeLMarker = new THREE.Mesh(
  lobeSphereGeo,
  new THREE.MeshBasicMaterial({ color: 0xf08a6c, depthTest: false, transparent: true, opacity: 0.9 })
);
const lobeRMarker = new THREE.Mesh(
  lobeSphereGeo,
  new THREE.MeshBasicMaterial({ color: 0x6cb8f0, depthTest: false, transparent: true, opacity: 0.9 })
);
lobeLMarker.renderOrder = 10;
lobeRMarker.renderOrder = 10;
debugGroup.add(lobeLMarker, lobeRMarker);

const arrowL = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0.05, 0xf08a6c, 0.02, 0.012);
const arrowR = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0.05, 0x6cb8f0, 0.02, 0.012);
debugGroup.add(arrowL, arrowR);

const hoverRing = new THREE.Mesh(
  new THREE.RingGeometry(0.014, 0.020, 32),
  new THREE.MeshBasicMaterial({
    color: 0xf08a6c,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
  })
);
hoverRing.visible = false;
hoverRing.renderOrder = 9;
modelGroup.add(hoverRing);

let meshData = null;
let physics = null;
let bodyMesh = null;
let wireMesh = null;
let underwearRig = null;
let hairRig = null;
let geometry = null;
let posAttr = null;
let nrmAttr = null;
let strainAttr = null;
let blushTex = null;

function getCacheKey(modelId, shapeId, scale) {
  return `${modelId}|${shapeId}|${scale.toFixed(2)}`;
}

function getCurrentModelMeta() {
  const m = BODY_MODELS[state.modelId];
  const s = BOTTOM_SHAPES[state.bottomShapeId];
  return {
    label: `${m.label} (${m.gender === 'male' ? 'Guy' : 'Gyal'})`,
    shape: s.label,
    gender: m.gender,
  };
}

function updateSummaryBadge() {
  const m = BODY_MODELS[state.modelId];
  const s = BOTTOM_SHAPES[state.bottomShapeId];
  const u = UNDERWEAR_STYLES[state.underwearId];
  summaryEl.textContent = `${m.label} (${m.gender === 'male' ? 'Guy' : 'Gyal'}) · ${s.label} · ${u.label}`;
}

function syncUnderwearVisibility() {
  if (underwearRig) {
    const styleCfg = UNDERWEAR_STYLES[state.underwearId];
    underwearRig.mesh.visible = styleCfg.shaderId > 0 && state.vizMode === 0;
  }
  if (hairRig) {
    hairRig.group.visible = state.vizMode !== 3;
  }
}

function syncStudioButtons() {
  document.querySelectorAll('[data-model]').forEach((b) => b.classList.toggle('active', b.dataset.model === state.modelId));
  document.querySelectorAll('[data-shape]').forEach((b) => b.classList.toggle('active', b.dataset.shape === state.bottomShapeId));
  document.querySelectorAll('[data-underwear]').forEach((b) => b.classList.toggle('active', b.dataset.underwear === state.underwearId));
  document.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('active', b.dataset.color === state.underwearColor));
  const chkTop = document.getElementById('chk-top');
  if (chkTop) chkTop.checked = state.showTop;
  const slVol = document.getElementById('sl-volume');
  if (slVol) {
    slVol.value = String(state.bottomScale);
    syncSliderUI(slVol, (v) => `${v.toFixed(2)}×`);
  }
}

function loadFigure({ applyModelDefaults = false, impulseOnReady = true, onLoaded = null } = {}) {
  const modelCfg = BODY_MODELS[state.modelId];

  if (applyModelDefaults) {
    state.bottomShapeId = modelCfg.defaultShape;
    state.underwearId = modelCfg.defaultUnderwear;
    state.showTop = modelCfg.defaultTop;
  }

  const key = getCacheKey(state.modelId, state.bottomShapeId, state.bottomScale);
  const existingParams = physics ? { ...physics.params } : null;

  let nextMesh = meshCache.get(key);
  if (!nextMesh) {
    nextMesh = buildAnatomyMesh({
      modelId: state.modelId,
      bottomShapeId: state.bottomShapeId,
      bottomScale: state.bottomScale,
    });
    // LRU eviction at 18 entries so a 4-hour Spankorium session keeps RAM flat!
    if (meshCache.size >= 18) {
      const oldestKey = meshCache.keys().next().value;
      meshCache.delete(oldestKey);
    }
    meshCache.set(key, nextMesh);
  }
  meshData = nextMesh;

  if (bodyMesh) modelGroup.remove(bodyMesh);
  if (wireMesh) modelGroup.remove(wireMesh);
  if (underwearRig) {
    modelGroup.remove(underwearRig.mesh);
    underwearRig.dispose();
  }
  if (hairRig) {
    modelGroup.remove(hairRig.group);
    hairRig.dispose();
  }
  if (geometry) geometry.dispose();
  if (blushTex) blushTex.dispose();

  const initParams = applyModelDefaults
    ? { ...TISSUE_PRESETS[modelCfg.defaultPreset] }
    : existingParams || { ...TISSUE_PRESETS.natural };

  physics = new GluteSoftBodyPhysics(meshData, { params: initParams });

  const styleCfg = UNDERWEAR_STYLES[state.underwearId];
  physics.setGarmentSupport(styleCfg.stiffnessMul, styleCfg.dampingMul);

  geometry = new THREE.BufferGeometry();
  posAttr = new THREE.BufferAttribute(physics.outPos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  nrmAttr = new THREE.BufferAttribute(physics.outNrm, 3);
  nrmAttr.setUsage(THREE.DynamicDrawUsage);
  strainAttr = new THREE.BufferAttribute(physics.vertexStrain, 1);
  strainAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('normal', nrmAttr);
  geometry.setAttribute('aStrain', strainAttr);
  geometry.setAttribute('aCompliance', new THREE.BufferAttribute(meshData.compliance, 1));
  geometry.setAttribute('aAO', new THREE.BufferAttribute(meshData.ao, 1));
  geometry.setAttribute('aGridUV', new THREE.BufferAttribute(meshData.gridUV, 2));
  geometry.setAttribute('aGridMask', new THREE.BufferAttribute(meshData.gridMask, 1));
  geometry.setAttribute('aRestPos', new THREE.BufferAttribute(meshData.restPositions, 3));
  geometry.setIndex(new THREE.BufferAttribute(meshData.indices, 1));

  blushTex = new THREE.DataTexture(
    physics.blushPixels,
    physics.blushSize,
    physics.blushSize,
    THREE.RGBAFormat
  );
  blushTex.magFilter = THREE.LinearFilter;
  blushTex.minFilter = THREE.LinearFilter;
  blushTex.wrapS = THREE.ClampToEdgeWrapping;
  blushTex.wrapT = THREE.ClampToEdgeWrapping;
  blushTex.needsUpdate = true;

  shaderUniforms.uBlushMap.value = blushTex;
  shaderUniforms.uHeightScale.value = meshData.heightScale;
  shaderUniforms.uSkinBase.value.setHex(modelCfg.skinBase);
  shaderUniforms.uSkinShadow.value.setHex(modelCfg.skinShadow);
  shaderUniforms.uBlushColor.value.setHex(modelCfg.blushColor);

  bodyMesh = new THREE.Mesh(geometry, skinMaterial);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  modelGroup.add(bodyMesh);

  wireMesh = new THREE.Mesh(geometry, wireMat);
  wireMesh.visible = state.vizMode === 3;
  modelGroup.add(wireMesh);

  underwearRig = createUnderwearRig(meshData, state.underwearId, state.underwearColor, state.showTop);
  modelGroup.add(underwearRig.mesh);
  hairRig = createHairAndHeadRig(modelCfg);
  modelGroup.add(hairRig.group);
  syncUnderwearVisibility();
  underwearRig.updateFromPhysics(physics);

  pedestalGroup.position.y = meshData.floorY;
  partyGame.setZonesFromMesh(meshData);

  syncStudioButtons();
  updateSummaryBadge();
  syncAllSlidersFromPhysics();

  if (applyModelDefaults) {
    document.querySelectorAll('[data-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === modelCfg.defaultPreset);
    });
  }

  if (impulseOnReady) physics.applyPelvicImpulse(0, 0.72, -0.15);
  if (onLoaded) onLoaded();
}

function scheduleFigureRebuild(opts = {}) {
  const modelCfg = BODY_MODELS[state.modelId];
  const targetShape = opts.applyModelDefaults ? modelCfg.defaultShape : state.bottomShapeId;
  const key = getCacheKey(state.modelId, targetShape, state.bottomScale);
  if (meshCache.has(key)) {
    loadFigure(opts);
    return;
  }
  buildToast.classList.add('show');
  requestAnimationFrame(() => {
    setTimeout(() => {
      loadFigure(opts);
      buildToast.classList.remove('show');
    }, 16);
  });
}

// ---------------------------------------------------------------------------
// 5. Floating Popups (Cooldown + Max 2 + Anti-Overlap!), 3D World Labels & Arcade Initials
// ---------------------------------------------------------------------------
const activePopups = [];
let lastPopupSpawnMs = 0;

function spawnFloatingPopup(worldPos, text, points, color = '#ffd43b', scale = 1.0, priority = false) {
  const now = performance.now();
  const isHighPriority = priority || points < 0 || scale >= 1.24;

  // Enforce crisp 420ms cooldown for standard hits so rapid combos don't spam overlapping pills!
  if (!isHighPriority && now - lastPopupSpawnMs < 420) {
    return;
  }
  lastPopupSpawnMs = now;

  // Hard cap: max 2 simultaneous popups (gracefully evict oldest if full)
  while (activePopups.length >= 2) {
    const oldest = activePopups.shift();
    if (oldest?.el?.parentNode) oldest.el.remove();
  }

  const proj = worldPos.clone().project(camera);
  let x = THREE.MathUtils.clamp((proj.x * 0.5 + 0.5) * window.innerWidth, 130, window.innerWidth - 130);
  let y = THREE.MathUtils.clamp((-proj.y * 0.5 + 0.5) * window.innerHeight, 120, window.innerHeight - 110);

  // Spatial anti-overlap offset against any currently visible popup
  for (const p of activePopups) {
    if (Math.abs(x - p.x) < 180 && Math.abs(y - p.y) < 62) {
      y = Math.max(108, p.y - 64);
    }
  }

  const clampedScale = THREE.MathUtils.clamp(scale || 1.0, 0.95, 1.92);
  const el = document.createElement('div');
  el.className = `hit-popup${clampedScale >= 1.24 ? ' spanko-big' : ''}`;
  el.style.setProperty('--popup-scale', clampedScale.toFixed(2));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.color = color;
  const ptsStr = points > 0 ? `+${points}` : points < 0 ? `${points}` : '';
  el.innerHTML = `${ptsStr ? `<span class="pts">${ptsStr}</span>` : ''}${text}`;
  popupsLayer.appendChild(el);

  const record = { el, x, y };
  activePopups.push(record);
  setTimeout(() => {
    const idx = activePopups.indexOf(record);
    if (idx !== -1) activePopups.splice(idx, 1);
    if (el.parentNode) el.remove();
  }, 2180);
}

function triggerPenaltyFlash() {
  penaltyFlashEl.classList.add('active');
  setTimeout(() => penaltyFlashEl.classList.remove('active'), 360);
}

let roundOverModalTimer = null;
function showCountdownStamp(text, color, isOver = false) {
  if (!countdownStampEl) return;
  countdownStampEl.classList.remove('pop', 'over');
  // Force CSS animation restart cleanly
  void countdownStampEl.offsetWidth;
  countdownStampEl.textContent = text;
  countdownStampEl.style.color = color;
  countdownStampEl.classList.add(isOver ? 'over' : 'pop');
}

let challengerBannerTimer = null;
function showChallengerReveal(pick) {
  const uStyle = UNDERWEAR_STYLES[pick.underwearId]?.label || '';
  document.getElementById('cb-kicker').textContent = '🎲 RANDOMIZED CHALLENGER';
  document.getElementById('cb-big').textContent = `${pick.modelName.toUpperCase()} · ${pick.genderLabel}!`;
  document.getElementById('cb-sub').textContent = `${pick.shapeLabel} · ${uStyle} · GET READY!`;
  challengerBanner.classList.add('show');
  clearTimeout(challengerBannerTimer);
  challengerBannerTimer = setTimeout(() => challengerBanner.classList.remove('show'), 2600);
}

const _tmpProj = new THREE.Vector3();
function updateWorldTargetLabels(targetState) {
  const p = targetState?.primary;
  if (p && p.center && state.vizMode === 0) {
    _tmpProj.set(p.center.x, p.center.y, p.center.z).applyMatrix4(modelGroup.matrixWorld).project(camera);
    if (_tmpProj.z < 1) {
      const sx = (_tmpProj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-_tmpProj.y * 0.5 + 0.5) * window.innerHeight;
      targetWorldLabel.hidden = false;
      targetWorldLabel.style.left = `${sx}px`;
      targetWorldLabel.style.top = `${sy - 26}px`;
      targetWorldLabel.style.color = p.tier.cssColor;
      const isSpanko = p.tier.id === 'spanko';
      const labelScale = isSpanko ? Math.min(1.48, 1.0 + partyGame.spankoStreak * 0.12) : 1.0;
      targetWorldLabel.style.transform = `translate(-50%, -135%) scale(${labelScale.toFixed(2)})`;
      twlTierEl.textContent = isSpanko && partyGame.spankoStreak >= 1
        ? `SPANKO! ×${partyGame.spankoStreak + 1}`
        : p.tier.label;
      twlCueEl.textContent = `· ${p.tier.cue}`;
    } else {
      targetWorldLabel.hidden = true;
    }
  } else {
    targetWorldLabel.hidden = true;
  }

  const h = targetState?.hazard;
  if (h && h.center && state.vizMode === 0) {
    _tmpProj.set(h.center.x, h.center.y, h.center.z).applyMatrix4(modelGroup.matrixWorld).project(camera);
    if (_tmpProj.z < 1) {
      const sx = (_tmpProj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-_tmpProj.y * 0.5 + 0.5) * window.innerHeight;
      hazardWorldLabel.hidden = false;
      hazardWorldLabel.style.left = `${sx}px`;
      hazardWorldLabel.style.top = `${sy - 26}px`;
    } else {
      hazardWorldLabel.hidden = true;
    }
  } else {
    hazardWorldLabel.hidden = true;
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function renderLeaderboard() {
  const container = document.getElementById('leaderboard-list');
  const crownTag = document.getElementById('crown-tag');
  const crownScore = document.getElementById('crown-score');
  const top = partyGame.leaderboard[0];
  if (crownTag && crownScore) {
    crownTag.textContent = top ? (top.initials || 'SPK') : '---';
    crownScore.textContent = top ? Number(top.score || 0).toLocaleString() : '0';
  }

  if (container) {
    if (!partyGame.leaderboard.length) {
      container.innerHTML = '<div class="hint-box" style="text-align:center">No scores yet — start a random round!</div>';
    } else {
      container.innerHTML = partyGame.leaderboard
        .slice(0, 15)
        .map(
          (row, idx) => `
          <div class="board-row ${row.id === state.newestEntryId ? 'newest' : ''}">
            <span class="board-rank">#${idx + 1}</span>
            <div class="board-name">
              <span class="board-initials">${escapeHtml(row.initials || row.playerName || 'SPK')}</span>
              <span class="board-sub">${escapeHtml(row.modelLabel || 'Studio')} · ${row.grade || 'C'} · ×${row.bestCombo || 0} · ✨${row.panacheCount || 0}</span>
            </div>
            <span class="board-score">${Number(row.score || 0).toLocaleString()}</span>
          </div>`
        )
        .join('');
    }
  }
  if (hofModal && hofModal.open) {
    renderHallOfFame();
  }
  stageHofBackdrop.redraw(partyGame);
}

// --- 🏆 SPANKO'S HALL OF FAME — VIP High Scoreboard Modal ---
const hofModal = document.getElementById('hof-modal');
const hofAttractNote = document.getElementById('hof-attract-note');
let hofAutoCloseTimer = null;
let hofOpenedByAttract = false;

function renderHallOfFame() {
  const podiumEl = document.getElementById('hof-podium');
  const awardsEl = document.getElementById('hof-awards');
  const statsEl = document.getElementById('hof-stats');
  const tbodyEl = document.getElementById('hof-table-body');
  if (!podiumEl || !awardsEl || !statsEl || !tbodyEl) return;

  const board = partyGame.leaderboard;
  const medals = ['👑', '🥈', '🥉'];
  const slotTitles = ['#1 REIGNING CHAMPION', '#2 VIP RUNNER-UP', '#3 BRONZE SHOWSTOPPER'];

  const podiumCards = [0, 1, 2].map((idx) => {
    const row = board[idx];
    const rankNum = idx + 1;
    if (!row) {
      return `
        <div class="podium-card rank-${rankNum}">
          <span class="podium-medal">${medals[idx]}</span>
          <span class="podium-tag" style="opacity:0.35">---</span>
          <span class="podium-score" style="opacity:0.45">OPEN SLOT</span>
          <span class="podium-meta">${slotTitles[idx]}</span>
        </div>`;
    }
    const isNew = row.id === state.newestEntryId;
    return `
      <div class="podium-card rank-${rankNum}${isNew ? ' newest' : ''}">
        <span class="podium-medal">${medals[idx]}</span>
        <span class="podium-tag">${escapeHtml(row.initials || 'SPK')}</span>
        <span class="podium-score">${Number(row.score || 0).toLocaleString()} PTS</span>
        <span class="podium-grade">${escapeHtml(row.grade || 'C')} · ${escapeHtml(row.title || 'GUEST')}</span>
        <span class="podium-meta">${escapeHtml(row.modelLabel || 'Studio')} · ×${row.bestCombo || 0} combo · ✨${row.panacheCount || 0}</span>
      </div>`;
  });
  podiumEl.innerHTML = podiumCards.join('');

  const sup = partyGame.getPartySuperlatives();
  const awardDefs = [
    { label: '⚡ Most Panache', data: sup.mostPanache },
    { label: '🔥 Longest Combo', data: sup.longestCombo },
    { label: '🚨 Biggest Menace', data: sup.biggestMenace },
    { label: '💥 Hardest Wallop', data: sup.hardestWallop },
  ];
  awardsEl.innerHTML = awardDefs
    .map(
      (a) => `
      <div class="award-card">
        <span class="award-label">${a.label}</span>
        <div class="award-row">
          <span class="award-tag">${escapeHtml(a.data?.initials || '---')}</span>
          <span class="award-val">${escapeHtml(a.data?.value || '—')}</span>
        </div>
      </div>`
    )
    .join('');

  const st = partyGame.partyStats || {};
  statsEl.innerHTML = `
    <div class="hof-stat-item"><small>Total Spanks</small><strong>${Number(st.totalSpanks || 0).toLocaleString()}</strong></div>
    <div class="hof-stat-item"><small>Guys vs. Gyals</small><strong>♂ ${Number(st.guysSpanked || 0)} · ♀ ${Number(st.gyalsSpanked || 0)}</strong></div>
    <div class="hof-stat-item"><small>Rounds Played</small><strong>${Number(st.totalRounds || 0)}</strong></div>
    <div class="hof-stat-item"><small>Peak Jiggle</small><strong>${Math.round(st.peakDispMm || 0)} mm</strong></div>
  `;

  if (!board.length) {
    tbodyEl.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:14px">No scores recorded yet — hit Play to claim the #1 Crown!</td></tr>`;
  } else {
    const rest = board.slice(3, 20);
    if (!rest.length) {
      tbodyEl.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:12px">All ${board.length} legends are currently on the VIP Podium above — play a round to climb the ranks!</td></tr>`;
    } else {
      tbodyEl.innerHTML = rest
        .map(
          (row, i) => `
          <tr class="${row.id === state.newestEntryId ? 'newest' : ''}">
            <td class="num" style="text-align:left;color:var(--text-muted)">#${i + 4}</td>
            <td class="tag-cell">${escapeHtml(row.initials || 'SPK')}</td>
            <td>${escapeHtml(row.grade || 'C')}</td>
            <td>${escapeHtml(row.modelLabel || 'Studio')}</td>
            <td class="num">×${row.bestCombo || 0}</td>
            <td class="num">✨${row.panacheCount || 0}</td>
            <td class="num" style="font-weight:900;color:#fff">${Number(row.score || 0).toLocaleString()}</td>
          </tr>`
        )
        .join('');
    }
  }
}

function closeHallOfFame() {
  clearTimeout(hofAutoCloseTimer);
  hofAutoCloseTimer = null;
  hofOpenedByAttract = false;
  if (hofAttractNote) hofAttractNote.hidden = true;
  if (hofModal && hofModal.open) {
    try { hofModal.close(); } catch {}
  }
}

function openHallOfFame(autoCloseMs = 0, fromAttract = false) {
  if (!hofModal || partyGame.active || roundModal?.open) return;
  clearTimeout(hofAutoCloseTimer);
  hofOpenedByAttract = !!fromAttract;
  if (hofAttractNote) hofAttractNote.hidden = !fromAttract;
  renderHallOfFame();
  if (!hofModal.open && typeof hofModal.showModal === 'function') {
    try { hofModal.showModal(); } catch {}
  }
  if (autoCloseMs > 0) {
    hofAutoCloseTimer = setTimeout(() => {
      closeHallOfFame();
      setImmersiveMode(true);
      if (attract.enabled && !attract.active) enterAttractMode();
    }, autoCloseMs);
  }
}

function renderSpankLog() {
  const container = document.getElementById('spank-log-list');
  if (!container) return;
  if (!partyGame.log.length) {
    container.innerHTML = '<div style="color:var(--text-muted);text-align:center;padding:8px">Waiting for first spank…</div>';
    return;
  }
  container.innerHTML = partyGame.log
    .slice(0, 60)
    .map(
      (item) => `
      <div class="log-entry ${item.panache || item.type === 'round_end' ? 'highlight' : ''}" style="${item.type === 'penalty' ? 'color:#ff5f6d' : item.type === 'overspank' ? 'color:#ffa94d' : ''}">
        <span class="ts">[${item.timeStr}]</span>${escapeHtml(item.text)}
      </div>`
    )
    .join('');
}

// Party HUD refs
const partyHudEl = document.getElementById('party-hud');
const partyTimeEl = document.getElementById('party-time');
const bigRoundTimerEl = document.getElementById('big-round-timer');
const bigRoundTimerNumEl = document.getElementById('brt-num');
const bigRoundTimerFillEl = document.getElementById('brt-fill');
const partyScoreEl = document.getElementById('party-score');
const partyComboEl = document.getElementById('party-combo');
const partyZoneTextEl = document.getElementById('party-zone-text');
const partyZoneDotEl = document.getElementById('party-zone-dot');
const partyFeverBadgeEl = document.getElementById('party-fever-badge');
const partyFeverFillEl = document.getElementById('party-fever-fill');
const partyFeedbackEl = document.getElementById('party-feedback');
const btnPartyToggle = document.getElementById('btn-party-toggle');
const btnQuickParty = document.getElementById('btn-quick-party');
const roundModal = document.getElementById('round-modal');

function updatePartyHUD() {
  const snap = partyGame.getSnapshot();
  document.body.classList.toggle('round-active', snap.active);
  partyHudEl.hidden = !snap.active;
  if (bigRoundTimerEl) bigRoundTimerEl.hidden = !snap.active;
  if (!snap.active) return;

  partyHudEl.classList.toggle('fever', snap.feverActive);
  const timeStr = snap.timeLeft.toFixed(1);
  partyTimeEl.textContent = `${timeStr}s`;
  if (bigRoundTimerNumEl) bigRoundTimerNumEl.textContent = timeStr;
  if (bigRoundTimerFillEl) {
    const pct = Math.max(0, Math.min(100, (snap.timeLeft / Math.max(1, partyGame.roundDuration || 30)) * 100));
    bigRoundTimerFillEl.style.width = `${pct.toFixed(1)}%`;
  }
  if (bigRoundTimerEl) {
    bigRoundTimerEl.classList.toggle('urgent', snap.timeLeft <= 5.0);
    bigRoundTimerEl.classList.toggle('warn', snap.timeLeft > 5.0 && snap.timeLeft <= 10.0);
  }
  partyScoreEl.textContent = snap.score.toLocaleString();
  partyComboEl.textContent = `×${snap.combo}`;
  partyFeverFillEl.style.width = `${Math.round(snap.fever)}%`;
  partyFeverBadgeEl.textContent = snap.feverActive ? '🔥 FEVER ×2!' : `FEVER ${Math.round(snap.fever)}%`;

  if (snap.zone && snap.tier) {
    partyZoneTextEl.textContent = `${snap.tier.label} · ${snap.zone.label.toUpperCase()} (${snap.tier.cue})`;
    partyZoneDotEl.style.background = snap.tier.cssColor;
    partyZoneDotEl.style.color = snap.tier.cssColor;
  }

  partyFeedbackEl.textContent = snap.lastFeedbackText;
  partyFeedbackEl.style.color = snap.lastFeedbackColor;

  for (const key of ['vigor', 'energy', 'style', 'panache']) {
    const v = Math.round(snap.pillars[key]);
    document.getElementById(`pil-${key}-val`).textContent = String(v);
    document.getElementById(`pil-${key}-bar`).style.width = `${v}%`;
  }
}

function setPartyButtonLabels(active) {
  const sec = Math.round(partyGame.roundDuration || 30);
  btnPartyToggle.textContent = active ? '⏹ Stop Round' : `🎲 Play ${sec}s Round`;
  btnPartyToggle.classList.toggle('stop', active);
  btnQuickParty.textContent = active ? '⏹ Stop Round' : `🎲 Play ${sec}s Round`;
  btnQuickParty.classList.toggle('stop', active);
  const immStart = document.getElementById('btn-immersive-start');
  if (immStart) immStart.textContent = `🎲 Play ${sec}s Round`;
}

// --- Classic 3-Letter Arcade Initials Drum Controller + 20s Auto-Idle Return ---
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const arcadeInitials = ['A', 'A', 'A'];
let activeDrumIdx = 0;
let arcadeInitialsEdited = false;

const modalTimeoutSecEl = document.getElementById('modal-timeout-sec');
const modalTimeoutFillEl = document.getElementById('modal-timeout-fill');
const roundModalTimerState = {
  duration: 20.0,
  remaining: 20.0,
};

function resetRoundModalTimeout() {
  roundModalTimerState.remaining = roundModalTimerState.duration;
  if (modalTimeoutSecEl) modalTimeoutSecEl.textContent = `${Math.ceil(roundModalTimerState.remaining)}s`;
  if (modalTimeoutFillEl) modalTimeoutFillEl.style.width = '100%';
}

function stepRoundModalTimeout(dt) {
  if (!roundModal?.open) return;
  roundModalTimerState.remaining = Math.max(0, roundModalTimerState.remaining - dt);
  const pct = (roundModalTimerState.remaining / roundModalTimerState.duration) * 100;
  if (modalTimeoutFillEl) modalTimeoutFillEl.style.width = `${pct.toFixed(1)}%`;
  if (modalTimeoutSecEl) modalTimeoutSecEl.textContent = `${Math.ceil(roundModalTimerState.remaining)}s`;

  if (roundModalTimerState.remaining <= 0) {
    // Auto-save meaningful scores (using typed tag, or 'GST' if untouched), then return to idling embedded Dancing Mode!
    const pendingScore = partyGame.pendingSummary?.score || 0;
    if (pendingScore > 0 || arcadeInitialsEdited) {
      const tag = arcadeInitialsEdited ? arcadeInitials.join('') : 'GST';
      const committed = partyGame.commitPendingScore(tag);
      if (committed) {
        state.newestEntryId = committed.id;
        renderLeaderboard();
        renderSpankLog();
      }
    } else {
      partyGame.pendingSummary = null;
    }
    try { roundModal.close(); } catch {}
    setImmersiveMode(true);
    if (attract.enabled && !attract.active) {
      enterAttractMode();
    }
  }
}

function renderArcadeDrums() {
  for (let i = 0; i < 3; i++) {
    const el = document.getElementById(`drum-${i}`);
    if (!el) continue;
    el.textContent = arcadeInitials[i];
    el.classList.toggle('active', i === activeDrumIdx);
  }
}

function stepDrum(idx, delta) {
  activeDrumIdx = idx;
  arcadeInitialsEdited = true;
  resetRoundModalTimeout();
  const cur = ALPHABET.indexOf(arcadeInitials[idx]);
  const next = (cur + delta + ALPHABET.length) % ALPHABET.length;
  arcadeInitials[idx] = ALPHABET[next];
  audio.playArcadeBlip(delta > 0);
  renderArcadeDrums();
}

document.querySelectorAll('[data-drum-up]').forEach((btn) => {
  btn.addEventListener('click', () => stepDrum(Number(btn.dataset.drumUp), 1));
});
document.querySelectorAll('[data-drum-down]').forEach((btn) => {
  btn.addEventListener('click', () => stepDrum(Number(btn.dataset.drumDown), -1));
});
document.querySelectorAll('[data-drum-select]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeDrumIdx = Number(btn.dataset.drumSelect);
    resetRoundModalTimeout();
    audio.playArcadeBlip(false);
    renderArcadeDrums();
  });
});

function commitArcadeInitials(playAgainAfter) {
  const tag = arcadeInitials.join('');
  const committed = partyGame.commitPendingScore(tag);
  if (committed) {
    state.newestEntryId = committed.id;
    audio.playVictoryFanfare();
    renderLeaderboard();
    renderSpankLog();
    // Celebratory 3D golden confetti fountain if player cracked the Top 3!
    const rankIdx = partyGame.leaderboard.findIndex((r) => r.id === committed.id);
    if (rankIdx >= 0 && rankIdx < 3) {
      impactSparks.fountain(72);
    }
  }
  roundModal.close();
  if (playAgainAfter) {
    startRandomPartyRound();
  } else {
    activateTab('party');
    // Auto-close Hall of Fame back to idling embedded view after 20s if guest walks away!
    openHallOfFame(20000, false);
  }
}

document.getElementById('modal-save').addEventListener('click', () => commitArcadeInitials(true));
document.getElementById('modal-save-board').addEventListener('click', () => commitArcadeInitials(false));

// Keyboard support for classic 3-letter arcade entry while modal is open!
window.addEventListener('keydown', (e) => {
  if (!roundModal.open) return;
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    stepDrum(activeDrumIdx, 1);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    stepDrum(activeDrumIdx, -1);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    activeDrumIdx = (activeDrumIdx + 1) % 3;
    audio.playArcadeBlip(false);
    renderArcadeDrums();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    activeDrumIdx = (activeDrumIdx + 2) % 3;
    audio.playArcadeBlip(false);
    renderArcadeDrums();
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    resetRoundModalTimeout();
    activeDrumIdx = Math.max(0, activeDrumIdx - 1);
    arcadeInitials[activeDrumIdx] = 'A';
    audio.playArcadeBlip(false);
    renderArcadeDrums();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    commitArcadeInitials(false);
  } else if (/^[a-zA-Z0-9]$/.test(e.key)) {
    e.preventDefault();
    arcadeInitialsEdited = true;
    resetRoundModalTimeout();
    arcadeInitials[activeDrumIdx] = e.key.toUpperCase();
    audio.playArcadeBlip(true);
    if (activeDrumIdx < 2) activeDrumIdx++;
    renderArcadeDrums();
  }
});

// --- Always Randomized Guy-or-Gyal Round Launch with 3, 2, 1, SPANKO! Countdown ---
let preRoundCountdownActive = false;
let preRoundTimers = [];

function cancelPreRoundCountdown() {
  for (const id of preRoundTimers) clearTimeout(id);
  preRoundTimers = [];
  preRoundCountdownActive = false;
  if (challengerBanner) challengerBanner.classList.remove('show');
  if (!partyGame.active) {
    document.body.classList.remove('round-active');
    setPartyButtonLabels(false);
  }
}

function runPreRoundCountdown(pick) {
  cancelPreRoundCountdown();
  preRoundCountdownActive = true;
  document.body.classList.add('round-active');
  setPartyButtonLabels(true);
  showChallengerReveal(pick);

  const steps = [
    { delay: 0, text: '3', color: '#ffd43b', beep: 3 },
    { delay: 820, text: '2', color: '#ffa94d', beep: 2 },
    { delay: 1640, text: '1', color: '#ff47a3', beep: 1 },
  ];

  for (const s of steps) {
    preRoundTimers.push(
      setTimeout(() => {
        if (!preRoundCountdownActive) return;
        showCountdownStamp(s.text, s.color, false);
        try { audio.playCountdownBeep(s.beep); } catch {}
        if (physics) physics.applyPelvicImpulse(0, 0.55, -0.14);
      }, s.delay)
    );
  }

  preRoundTimers.push(
    setTimeout(() => {
      if (!preRoundCountdownActive) return;
      preRoundCountdownActive = false;
      preRoundTimers = [];
      if (challengerBanner) challengerBanner.classList.remove('show');
      showCountdownStamp('SPANKO!!', '#ffd43b', true);
      try { audio.playVictoryFanfare(); } catch {}
      impactSparks.fountain(56);
      triggerCameraShake(0.018);
      partyGame.startRound(getCurrentModelMeta());
      setPartyButtonLabels(true);
      updatePartyHUD();
    }, 2460)
  );
}

function startRandomPartyRound() {
  unlockAudioEngines();
  clearTimeout(roundOverModalTimer);
  closeHallOfFame();
  exitAttractMode();
  if (roundModal?.open) {
    try { roundModal.close(); } catch {}
  }
  if (preRoundCountdownActive) {
    cancelPreRoundCountdown();
    updatePartyHUD();
    return;
  }
  if (partyGame.active) {
    partyGame.stopRound(false);
    setPartyButtonLabels(false);
    updatePartyHUD();
    return;
  }

  // Start hypnotic party track automatically if not muted!
  if (!partyMusic.muted && !partyMusic.playing) {
    partyMusic.start();
    syncMusicButtons();
  }

  // Always randomize: fair 50/50 Guy or Gyal + random bottom shape + outfit!
  const pick = pickRandomChallenger(BODY_MODELS, BOTTOM_SHAPES, UNDERWEAR_COLORS);
  state.modelId = pick.modelId;
  state.bottomShapeId = pick.bottomShapeId;
  state.bottomScale = pick.bottomScale;
  state.underwearId = pick.underwearId;
  state.underwearColor = pick.underwearColor;
  state.showTop = pick.showTop;

  // Switch automatically to Slap tool & Studio view + crisp rear 3/4 view!
  document.querySelector('[data-tool="slap"]')?.click();
  if (state.vizMode !== 0) document.querySelector('[data-viz="0"]')?.click();
  state.cameraLerp = {
    pos: new THREE.Vector3(0.30, -0.02, 1.06),
    target: new THREE.Vector3(0, -0.07, 0.03),
    t: 0,
  };

  scheduleFigureRebuild({
    applyModelDefaults: false,
    impulseOnReady: true,
    onLoaded: () => {
      runPreRoundCountdown(pick);
    },
  });
}

partyGame.onEvent = (type, payload) => {
  if (type === 'log_updated') renderSpankLog();
  if (type === 'board_updated') renderLeaderboard();
  if (type === 'fever_start') {
    audio.playVictoryFanfare();
    showCountdownStamp('🔥 FEVER ×2!! 🔥', '#ffd43b', false);
    triggerCameraShake(0.022);
    impactSparks.fountain(68);
  }
  if (type === 'penalty') {
    audio.playPenaltyBuzzer();
    triggerPenaltyFlash();
    triggerCameraShake(0.026);
  }
  if (type === 'overspank') {
    audio.playComedyBonk();
    triggerCameraShake(0.014);
  }
  if (type === 'low_blow') {
    audio.playCrazayyGroinSound(payload.gender || BODY_MODELS[state.modelId]?.gender);
    triggerPenaltyFlash();
    triggerCameraShake(0.032);
    // Funny physical flinch-hop!
    state.hopTimer = 0;
    if (physics) physics.applyPelvicImpulse(0, 1.45, -0.65);
  }
  if (type === 'countdown') {
    const sec = payload.seconds;
    const colors = { 3: '#ffd43b', 2: '#ff7b54', 1: '#ff47a3' };
    showCountdownStamp(`${sec} SPANKO!`, colors[sec] || '#ffd43b', false);
    audio.playCountdownBeep(sec);
  }
  if (type === 'round_end') {
    setPartyButtonLabels(false);
    updatePartyHUD();
    renderLeaderboard();
    renderSpankLog();
    clearTimeout(roundOverModalTimer);
    if (payload?.openInitialsEntry && payload?.summary) {
      const s = payload.summary;
      showCountdownStamp('OVER!!', '#ffd43b', true);
      try { audio.playRoundOverHorn(); } catch {}

      // Let "OVER!!" breathe for 1.35s so the finish feels celebratory instead of abrupt!
      roundOverModalTimer = setTimeout(() => {
        if (partyGame.active) return; // player already started a new round!
        try { audio.playVictoryFanfare(); } catch {}
        const setTxt = (id, val) => {
          const el = document.getElementById(id);
          if (el) el.textContent = val;
        };
        setTxt('modal-grade', `${s.grade || 'C'} · ${s.title || 'GUEST'}`);
        setTxt('modal-title', `Challenger: ${s.modelLabel || 'Studio'}`);
        setTxt('modal-score', Number(s.score || 0).toLocaleString());
        setTxt('modal-hits', String(s.hits ?? 0));
        setTxt('modal-combo', `×${s.bestCombo ?? 0}`);
        setTxt('modal-panache', String(s.panacheCount ?? 0));
        setTxt('modal-penalties', String(s.penalties ?? 0));

        arcadeInitials[0] = 'A';
        arcadeInitials[1] = 'A';
        arcadeInitials[2] = 'A';
        arcadeInitialsEdited = false;
        activeDrumIdx = 0;
        renderArcadeDrums();
        resetRoundModalTimeout();

        if (roundModal && !roundModal.open && typeof roundModal.showModal === 'function') {
          try { roundModal.showModal(); } catch {}
        }
      }, 1350);
    }
  }
};

// ---------------------------------------------------------------------------
// 6. Direct Pointer Interaction + True Gesture Momentum (GENTLE / FIRM / SPANKO!)
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const dragPlane = new THREE.Plane();
const dragStartWorld = new THREE.Vector3();
const dragCurrWorld = new THREE.Vector3();
const invModelMatrix = new THREE.Matrix4();

function updateNDC(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function raycastBody(e) {
  if (!bodyMesh) return null;
  updateNDC(e);
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObject(bodyMesh, false);
  if (!hits.length) return null;
  const hit = hits[0];
  invModelMatrix.copy(modelGroup.matrixWorld).invert();
  const localPt = hit.point.clone().applyMatrix4(invModelMatrix);
  const localNrm = hit.face.normal.clone().normalize();
  return { worldPoint: hit.point, localPoint: localPt, localNormal: localNrm };
}

function positionHoverRing(hit) {
  if (!hit) {
    hoverRing.visible = false;
    viewport.classList.remove('interactive-hover');
    return;
  }
  hoverRing.visible = true;
  hoverRing.position.copy(hit.localPoint).addScaledVector(hit.localNormal, 0.006);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.localNormal);
  hoverRing.quaternion.copy(q);
  viewport.classList.add('interactive-hover');

  if (state.tool === 'slap' && !attract.active) {
    const worldNrm = hit.localNormal.clone().transformDirection(modelGroup.matrixWorld).normalize();
    implementRig.setHoverTarget(
      hit.worldPoint,
      worldNrm,
      THREE.MathUtils.clamp(state.approachSpeedPx / 1000, 0, 1),
      false
    );
  }
}

function isIdleReadyToStart() {
  return !partyGame.active && !preRoundCountdownActive && !roundModal?.open && !hofModal?.open;
}

function executeSpankStrike(hit, tangentVel, momentum, swipeSpeedPx) {
  const mom = THREE.MathUtils.clamp(momentum, 0.08, 1.0);
  // Scale actual physical slap impulse directly to the player's momentum!
  const physStrength = 0.45 + mom * 1.85;

  physics.applySlap({
    point: [hit.localPoint.x, hit.localPoint.y, hit.localPoint.z],
    normal: [hit.localNormal.x, hit.localNormal.y, hit.localNormal.z],
    tangentVelocity: tangentVel,
    strength: physStrength,
    radius: 0.13 + mom * 0.04,
  });
  audio.playSlap(physStrength);
  hoverRing.scale.setScalar(1.35 + mom * 0.95);

  // When idling, a hard spank (mouse swipe, whip-click, or Dough-Cam smack!) launches a new round!
  if (isIdleReadyToStart() && mom >= 0.56) {
    const worldNrm = hit.localNormal.clone().transformDirection(modelGroup.matrixWorld).normalize();
    implementRig.triggerStrike(hit.worldPoint, worldNrm, 0xffd43b, mom, tangentVel);
    impactSparks.burst(hit.worldPoint, worldNrm, 0xffd43b, 44, 1.9, true);
    triggerCameraShake(0.018);
    startRandomPartyRound();
    return;
  }

  const angleFlair = Math.abs(camera.position.x) > 0.25 ? 1.12 : 1.0;

  const res = partyGame.registerSpank({
    localPoint: hit.localPoint,
    momentum: mom,
    swipeSpeedPx,
    physicsTelemetry: physics.telemetry,
    modelMeta: getCurrentModelMeta(),
    cameraAngleBonus: angleFlair,
    heightScale: meshData?.heightScale || 1.0,
  });

  // 3D Impact Spark, Birthday Confetti & Virtual Implement Landing Stamp at exact strike point!
  const worldNrm = hit.localNormal.clone().transformDirection(modelGroup.matrixWorld).normalize();
  let strikeHex = mom >= 0.66 ? 0xff47a3 : mom >= 0.34 ? 0xffa94d : 0x48dbfb;
  if (res.isPenalty || res.isLowBlow) {
    strikeHex = 0xff2b44;
    impactSparks.burst(hit.worldPoint, worldNrm, 0xff2b44, 34, 1.75, false);
  } else if (res.isPanache || res.tierId === 'spanko' || (res.spankoStreak || 0) >= 2) {
    strikeHex = 0xff47a3;
    impactSparks.burst(hit.worldPoint, worldNrm, 0xff47a3, 42, 1.85, true);
    triggerCameraShake(0.014 + mom * 0.012);
  } else if (res.hit) {
    strikeHex = res.tierId === 'gentle' ? 0x48dbfb : 0xffa94d;
    impactSparks.burst(hit.worldPoint, worldNrm, strikeHex, 18 + Math.round(mom * 14), 1.15 + mom * 0.5, false);
    if (mom > 0.55) triggerCameraShake(0.008);
  } else {
    impactSparks.burst(hit.worldPoint, worldNrm, strikeHex, 12 + Math.round(mom * 18), 0.95 + mom * 0.75, mom >= 0.78);
    if (mom >= 0.75) triggerCameraShake(0.011);
  }
  implementRig.triggerStrike(hit.worldPoint, worldNrm, strikeHex, mom, tangentVel);

  // Play gentle gender-pitched vocal "ooh / aah" reaction (unless penalty, overspank, or crazayy low-blow!)
  if (!res.isPenalty && !res.isOverspank && !res.isLowBlow) {
    const gender = BODY_MODELS[state.modelId]?.gender || 'female';
    audio.playVocalReaction(mom, gender);
  }

  if (res.inGame) {
    if (res.isPenalty || res.isOverspank) {
      spawnFloatingPopup(hit.worldPoint, res.callout, res.points, res.color, res.popupScale || 1.18, true);
    } else if (res.hit) {
      audio.playComboChime(res.combo, res.isPanache, res.tierId);
      spawnFloatingPopup(hit.worldPoint, res.callout, res.points, res.color, res.popupScale || 1.0, !!res.isPanache);
    } else if (res.callout) {
      spawnFloatingPopup(hit.worldPoint, res.callout, 0, res.color, 1.0, false);
    }
    updatePartyHUD();
  } else if (res.callout) {
    if (res.isOverspank) audio.playComedyBonk();
    spawnFloatingPopup(hit.worldPoint, res.callout, 0, res.color, res.popupScale || 1.0, !!(res.isLowBlow || res.isOverspank));
  }
}

/**
 * Project a webcam dough/clothes strike (u in [0..1] L->R, v in [0..1] Top->Bottom)
 * onto the exact corresponding 3D posterior surface point on the active figure.
 */
function mapWebcamUVTo3DHit(u, v) {
  if (!meshData || !physics) return null;
  const hs = meshData.heightScale || 1.0;
  const halfW = (meshData.pelvisHalfWidth || 0.175) * 0.84;
  const tx = (u - 0.5) * 2.0 * halfW;
  const ty = (0.015 - v * 0.160) * hs;
  const tz = Math.max(meshData.lobeCenters.left[2], meshData.lobeCenters.right[2]) + 0.065;

  const restPos = meshData.restPositions;
  const restNrm = meshData.restNormals;
  const vCount = restPos.length / 3;

  let bestIdx = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    if (restNrm[i3 + 2] < 0.15) continue;
    if (Math.abs(restPos[i3]) > meshData.armExcludeX) continue;
    const dx = restPos[i3] - tx;
    const dy = restPos[i3 + 1] - ty;
    const dz = restPos[i3 + 2] - tz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i3;
    }
  }
  if (bestIdx < 0) return null;

  const localPoint = new THREE.Vector3(
    physics.outPos[bestIdx],
    physics.outPos[bestIdx + 1],
    physics.outPos[bestIdx + 2]
  );
  const localNormal = new THREE.Vector3(
    physics.outNrm[bestIdx],
    physics.outNrm[bestIdx + 1],
    physics.outNrm[bestIdx + 2]
  ).normalize();
  const worldPoint = localPoint.clone().applyMatrix4(modelGroup.matrixWorld);
  return { localPoint, worldPoint, localNormal };
}

const idleCanvasSwipe = {
  active: false,
  startX: 0,
  startY: 0,
  lastX: 0,
  lastY: 0,
  lastTime: 0,
};

function triggerIdleViewportStart() {
  idleCanvasSwipe.active = false;
  audio.playSlap(1.55);
  impactSparks.fountain(48);
  triggerCameraShake(0.018);
  startRandomPartyRound();
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !physics) return;
  const now = performance.now();
  // Decay stale hover velocity if user paused gently before clicking (makes GENTLE super reliable!)
  const pauseSec = (now - state.lastHoverTime) / 1000;
  const effApproach = pauseSec > 0.16 ? state.approachSpeedPx * Math.exp(-(pauseSec - 0.16) * 8) : state.approachSpeedPx;

  const hit = raycastBody(e);
  if (!hit) {
    // Allow a hard whip-click or fast spank-swipe ANYWHERE on the main viewport while idling to start a round!
    if (isIdleReadyToStart() && state.tool === 'slap') {
      if (effApproach >= 520) {
        triggerIdleViewportStart();
        return;
      }
      idleCanvasSwipe.active = true;
      idleCanvasSwipe.startX = e.clientX;
      idleCanvasSwipe.startY = e.clientY;
      idleCanvasSwipe.lastX = e.clientX;
      idleCanvasSwipe.lastY = e.clientY;
      idleCanvasSwipe.lastTime = now;
    }
    return;
  }

  state.isInteracting = true;
  controls.enabled = false;
  viewport.classList.add('interactive-active');
  renderer.domElement.setPointerCapture(e.pointerId);

  state.lastPointerX = e.clientX;
  state.lastPointerY = e.clientY;
  state.lastPointerTime = now;

  if (state.tool === 'slap') {
    // Map cursor approach speed smoothly to [0.16 (GENTLE) .. 0.88 (SPANKO!)]
    // Slow/paused tap (<220 px/s) -> GENTLE (~0.20)
    // Brisk click (240..720 px/s) -> FIRM (~0.52)
    // Whip-click (>850 px/s) -> SPANKO! (~0.82)
    const clickMomentum = THREE.MathUtils.clamp(0.16 + effApproach / 1050, 0.16, 0.90);
    executeSpankStrike(hit, [0, 0.10 + clickMomentum * 0.25, 0], clickMomentum, effApproach);
  } else if (state.tool === 'poke') {
    physics.setPoke({
      point: [hit.localPoint.x, hit.localPoint.y, hit.localPoint.z],
      normal: [hit.localNormal.x, hit.localNormal.y, hit.localNormal.z],
      depth: 0.032,
      radius: 0.095,
    });
  } else if (state.tool === 'grab') {
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hit.worldPoint);
    dragStartWorld.copy(hit.worldPoint);
    state.grabLocalOrigin = hit.localPoint.clone();
    physics.setGrab({
      origin: [hit.localPoint.x, hit.localPoint.y, hit.localPoint.z],
      delta: [0, 0, 0],
      strength: 1.0,
    });
  } else if (state.tool === 'squeeze') {
    state.squeezeHeld = true;
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!physics) return;
  const now = performance.now();

  if (!state.isInteracting) {
    // Fast spank-swipe anywhere on the main canvas while idling launches a round!
    if (idleCanvasSwipe.active && isIdleReadyToStart() && state.tool === 'slap') {
      const dtS = Math.max(0.008, (now - idleCanvasSwipe.lastTime) / 1000);
      const spdS = Math.hypot(e.clientX - idleCanvasSwipe.lastX, e.clientY - idleCanvasSwipe.lastY) / dtS;
      const totalDist = Math.hypot(e.clientX - idleCanvasSwipe.startX, e.clientY - idleCanvasSwipe.startY);
      idleCanvasSwipe.lastX = e.clientX;
      idleCanvasSwipe.lastY = e.clientY;
      idleCanvasSwipe.lastTime = now;
      if (spdS >= 640 && totalDist >= 36) {
        triggerIdleViewportStart();
        return;
      }
    }

    const dtH = Math.max(0.008, (now - state.lastHoverTime) / 1000);
    const spd = Math.hypot(e.clientX - state.lastHoverX, e.clientY - state.lastHoverY) / dtH;
    state.approachSpeedPx = state.approachSpeedPx * 0.55 + Math.min(2200, spd) * 0.45;
    state.lastHoverX = e.clientX;
    state.lastHoverY = e.clientY;
    state.lastHoverTime = now;

    const hit = raycastBody(e);
    positionHoverRing(hit);
    return;
  }

  const dt = Math.max(0.008, (now - state.lastPointerTime) / 1000);
  const dxPx = e.clientX - state.lastPointerX;
  const dyPx = e.clientY - state.lastPointerY;
  state.lastPointerX = e.clientX;
  state.lastPointerY = e.clientY;
  state.lastPointerTime = now;

  if (state.tool === 'poke') {
    const hit = raycastBody(e);
    if (hit) {
      positionHoverRing(hit);
      physics.setPoke({
        point: [hit.localPoint.x, hit.localPoint.y, hit.localPoint.z],
        normal: [hit.localNormal.x, hit.localNormal.y, hit.localNormal.z],
        depth: 0.034,
        radius: 0.095,
        dragU: THREE.MathUtils.clamp(dxPx * 0.0022, -0.08, 0.08),
        dragV: THREE.MathUtils.clamp(-dyPx * 0.0022, -0.08, 0.08),
      });
    }
  } else if (state.tool === 'grab' && state.grabLocalOrigin) {
    updateNDC(e);
    raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, dragCurrWorld)) {
      const worldDelta = dragCurrWorld.clone().sub(dragStartWorld);
      const rotInv = new THREE.Quaternion().copy(modelGroup.quaternion).invert();
      const localDelta = worldDelta.applyQuaternion(rotInv);
      physics.setGrab({
        origin: [state.grabLocalOrigin.x, state.grabLocalOrigin.y, state.grabLocalOrigin.z],
        delta: [localDelta.x * 0.65, localDelta.y * 0.65, localDelta.z * 0.65],
        strength: 1.1,
      });
    }
  } else if (state.tool === 'slap') {
    // Sweeping swipe across the cheek -> effortless SPANKO! (high speed) or FIRM (medium swipe)!
    const speedPx = Math.hypot(dxPx, dyPx) / dt;
    if (speedPx > 460 && now - state.lastSwipeHitTime > 140) {
      const hit = raycastBody(e);
      if (hit) {
        state.lastSwipeHitTime = now;
        const swipeMomentum = THREE.MathUtils.clamp(0.45 + (speedPx - 420) / 850, 0.50, 1.0);
        executeSpankStrike(
          hit,
          [
            THREE.MathUtils.clamp(dxPx * 0.045, -2.0, 2.0),
            THREE.MathUtils.clamp(-dyPx * 0.045, -2.0, 2.0),
            0,
          ],
          swipeMomentum,
          speedPx
        );
      }
    }
  }
});

function endInteraction(e) {
  idleCanvasSwipe.active = false;
  if (!state.isInteracting) return;
  state.isInteracting = false;
  controls.enabled = true;
  viewport.classList.remove('interactive-active');
  if (e && e.pointerId !== undefined) {
    try { renderer.domElement.releasePointerCapture(e.pointerId); } catch {}
  }
  if (physics) {
    physics.setPoke(null);
    physics.setGrab(null);
  }
  state.grabLocalOrigin = null;
  state.squeezeHeld = false;
}

renderer.domElement.addEventListener('pointerup', endInteraction);
renderer.domElement.addEventListener('pointercancel', endInteraction);
window.addEventListener('pointerup', () => { idleCanvasSwipe.active = false; });

// ---------------------------------------------------------------------------
// 7. Motion Drivers, 4-Hour Spankorium Attract Director & Telemetry
// ---------------------------------------------------------------------------
let prevPelvisPos = { x: 0, y: 0, z: 0 };
let prevPelvisVel = { x: 0, y: 0, z: 0 };
let motionClock = 0;

const ATTRACT_ROUTINES = [
  { id: 'bounce', label: 'TECHNO BOUNCE' },
  { id: 'catwalk', label: 'CATWALK SPIN' },
  { id: 'acidShake', label: 'ACID SHAKE' },
  { id: 'showcase', label: '360° CLUB SHOWCASE' },
];
const CLUB_NEON_COLORS = [0xff3ea5, 0x2ef2ff, 0xa8ff3e, 0xffa94d];

const attract = {
  enabled: true,
  active: false,
  idleTimeoutSec: 18,
  lastActivityMs: performance.now(),
  routineIdx: 0,
  routineTimer: 0,
  trackTimer: 0,
  swapTimer: 0,
  camTimer: 0,
  camIdx: 0,
  marqueeTimer: 0,
  marqueeIdx: 0,
  hofTimer: 0,
  lastBeatIndex: -1,
  lastWakeX: 0,
  lastWakeY: 0,
};

const ATTRACT_CAMS = [
  { pos: new THREE.Vector3(0.45, 0.04, 2.88), target: new THREE.Vector3(0, -0.02, 0.0) },
  { pos: new THREE.Vector3(2.45, 0.02, 0.65), target: new THREE.Vector3(0, -0.02, 0.0) },
  { pos: new THREE.Vector3(0.32, 0.06, 3.05), target: new THREE.Vector3(0, -0.02, 0.0) },
  { pos: new THREE.Vector3(-0.68, -0.04, 2.75), target: new THREE.Vector3(0, -0.02, 0.0) },
  { pos: new THREE.Vector3(-0.45, 0.08, -2.95), target: new THREE.Vector3(0, -0.02, 0.0) },
];

function updateAttractMarquee() {
  if (!attract.active) {
    attractMarqueeEl.hidden = true;
    return;
  }
  attractMarqueeEl.hidden = false;
  const tr = partyMusic.getCurrentTrack();
  const top = partyGame.leaderboard[0];
  const routine = ATTRACT_ROUTINES[attract.routineIdx];
  const meta = getCurrentModelMeta();
  const messages = [
    `NOW SPINNING: ${tr.label.toUpperCase()} (${tr.bpm} BPM) · ${routine.label}`,
    top
      ? `👑 HIGH SCORE TO BEAT: [${top.initials}] ${top.score.toLocaleString()} PTS · SLAP DOUGH OR CLICK TO PLAY!`
      : `🎂 SPANKO'S SPANKORIUM · SLAP THE DOUGH OR CLICK TO PLAY!`,
    `ON STAGE: ${meta.label.toUpperCase()} · ${meta.shape.toUpperCase()} · 50/50 GUY OR GYAL EVERY ROUND!`,
  ];
  attractTextEl.textContent = messages[attract.marqueeIdx % messages.length];
}

function enterAttractMode() {
  if (partyGame.active || roundModal.open) return;
  if (attract.active) return;
  attract.active = true;
  attract.routineTimer = 0;
  attract.swapTimer = 0;
  attract.camTimer = 0;
  attract.marqueeTimer = 0;
  attract.hofTimer = 0;
  attract.lastBeatIndex = -1;
  stageHofBackdrop.redraw(partyGame);
  // Smoothly pull back to the hero club stage framing so dancer + background Hall of Fame shine!
  const heroCam = ATTRACT_CAMS[0];
  state.cameraLerp = { pos: heroCam.pos.clone(), target: heroCam.target.clone(), t: 0 };
  if (!partyMusic.muted && !partyMusic.playing) {
    partyMusic.start();
    syncMusicButtons();
  }
  updateAttractMarquee();
  const trigBtn = document.getElementById('btn-trigger-attract');
  if (trigBtn) trigBtn.textContent = '⏹ Stop Dance';
  if (physics) physics.applyPelvicImpulse(0, 0.95, -0.22);
}

function exitAttractMode() {
  attract.lastActivityMs = performance.now();
  if (hofOpenedByAttract) closeHallOfFame();
  if (!attract.active) return;
  attract.active = false;
  attractMarqueeEl.hidden = true;
  const trigBtn = document.getElementById('btn-trigger-attract');
  if (trigBtn) trigBtn.textContent = '🪩 Dance Now';
  // Restore lush velvet-rose studio rim lighting immediately
  rimLight.color.setHex(0xff5a9c);
  rimLight.intensity = 1.70;
  frontKeyLight.color.setHex(0xffd2c4);
  frontKeyLight.intensity = 1.35;
  plinthGlowRing.material.color.setHex(0xff4d8d);
}

function stepAttractDirector(dt, nowMs) {
  if (!attract.enabled || partyGame.active || preRoundCountdownActive || roundModal.open) {
    if (attract.active) exitAttractMode();
    return;
  }

  if (!attract.active) {
    if ((nowMs - attract.lastActivityMs) / 1000 >= attract.idleTimeoutSec) {
      enterAttractMode();
    }
    return;
  }

  attract.routineTimer += dt;
  attract.trackTimer += dt;
  attract.swapTimer += dt;
  attract.camTimer += dt;
  attract.marqueeTimer += dt;

  // Rotate marquee banner message every 6s
  if (attract.marqueeTimer >= 6.0) {
    attract.marqueeTimer = 0;
    attract.marqueeIdx = (attract.marqueeIdx + 1) % 3;
    updateAttractMarquee();
  }

  // Switch club dance choreography every 14s
  if (attract.routineTimer >= 14.0) {
    attract.routineTimer = 0;
    attract.routineIdx = (attract.routineIdx + 1) % ATTRACT_ROUTINES.length;
    updateAttractMarquee();
  }

  // Smooth club camera sweep every 9.5s
  if (attract.camTimer >= 9.5) {
    attract.camTimer = 0;
    attract.camIdx = (attract.camIdx + 1) % ATTRACT_CAMS.length;
    const view = ATTRACT_CAMS[attract.camIdx];
    state.cameraLerp = { pos: view.pos.clone(), target: view.target.clone(), t: 0 };
  }

  // Auto-rotate German Dungeon Acid Techno track every ~5 minutes (300s) in idling mode!
  if (attract.trackTimer >= 300.0) {
    attract.trackTimer = 0;
    partyMusic.nextTrack();
    if (!partyMusic.muted && partyMusic.playing) {
      syncMusicButtons();
    }
    updateAttractMarquee();
  }

  // Auto-swap to a brand-new randomized Guy or Gyal every 48s!
  if (attract.swapTimer >= 48.0) {
    attract.swapTimer = 0;
    const pick = pickRandomChallenger(BODY_MODELS, BOTTOM_SHAPES, UNDERWEAR_COLORS);
    state.modelId = pick.modelId;
    state.bottomShapeId = pick.bottomShapeId;
    state.bottomScale = pick.bottomScale;
    state.underwearId = pick.underwearId;
    state.underwearColor = pick.underwearColor;
    state.showTop = pick.showTop;
    scheduleFigureRebuild({
      applyModelDefaults: false,
      impulseOnReady: true,
      onLoaded: () => updateAttractMarquee(),
    });
  }

  // Beat-synced Berlin acid neon rim-light & stage LED ring pulse!
  const beatPulse = partyMusic.getBeatPulse();
  const colorIdx = Math.floor(motionClock / 7.5) % CLUB_NEON_COLORS.length;
  rimLight.color.setHex(CLUB_NEON_COLORS[colorIdx]);
  rimLight.intensity = 1.35 + beatPulse * 1.55;
  frontKeyLight.color.setHex(CLUB_NEON_COLORS[(colorIdx + 1) % CLUB_NEON_COLORS.length]);
  frontKeyLight.intensity = 0.95 + beatPulse * 0.55;
  plinthGlowRing.material.color.setHex(CLUB_NEON_COLORS[colorIdx]);
}

function updateMotionDrivers(dt) {
  motionClock += dt;

  let px = 0, py = 0, pz = 0;
  let rx = 0, ry = 0, rz = 0;
  let spinSpeed = state.turntable ? 0.55 : 0;

  // Beat-synced club dancing during 4-Hour Spankorium Attract Mode!
  if (attract.active) {
    const bpm = partyMusic.getCurrentBpm();
    const beatHz = bpm / 60; // ~2.23 - 2.42 beats/sec
    const w = motionClock * Math.PI * 2 * beatHz;
    const beatIdx = Math.floor(motionClock * beatHz);
    const routine = ATTRACT_ROUTINES[attract.routineIdx].id;

    // Fire a physical pelvic kick-beat bounce right on the dungeon techno kick!
    const isNewBeat = beatIdx !== attract.lastBeatIndex;
    if (isNewBeat) attract.lastBeatIndex = beatIdx;

    if (routine === 'bounce') {
      py += Math.abs(Math.sin(w * 0.5)) * 0.044;
      px += Math.sin(w * 0.25) * 0.028;
      rx += Math.sin(w * 0.5) * 0.095;
      rz += Math.sin(w * 0.25) * 0.075;
      spinSpeed = 0.62;
      if (isNewBeat) physics.applyPelvicImpulse((beatIdx % 2 === 0 ? 1 : -1) * 0.22, 0.92, -0.22);
    } else if (routine === 'catwalk') {
      py += Math.abs(Math.sin(w * 0.5)) * 0.032;
      px += Math.sin(w * 0.5) * 0.032;
      rz += Math.sin(w * 0.5) * 0.085;
      spinSpeed = 0.85;
      if (isNewBeat) physics.applyPelvicImpulse((beatIdx % 2 === 0 ? 1 : -1) * 0.42, 0.75, -0.16);
    } else if (routine === 'acidShake') {
      py += Math.sin(w * 2.0) * 0.030;
      pz += Math.cos(w * 2.0) * 0.022;
      rx += Math.sin(w * 2.0) * 0.135;
      rz += Math.sin(w * 0.5) * 0.068;
      spinSpeed = 0.48;
      if (isNewBeat && beatIdx % 2 === 0) physics.applyPelvicImpulse(0, 1.15, -0.28);
    } else {
      // 360 Club Showcase
      py += Math.sin(w * 0.5) * 0.026;
      rz += Math.sin(w * 0.25) * 0.055;
      spinSpeed = 1.05;
      if (isNewBeat && beatIdx % 2 === 0) physics.applyPelvicImpulse(0, 0.62, -0.14);
    }
  }

  if (state.hopTimer >= 0) {
    state.hopTimer += dt;
    const t = state.hopTimer;
    if (t < 0.36) {
      const u = t / 0.36;
      py += Math.sin(Math.PI * u) * 0.11;
      rx += Math.sin(Math.PI * u) * 0.04;
    } else if (t < 0.56) {
      const u = (t - 0.36) / 0.20;
      py -= Math.sin(Math.PI * u) * 0.028;
      if (t - dt < 0.36) physics.applyPelvicImpulse(0, 1.55, -0.35);
    } else {
      state.hopTimer = -1;
    }
  }

  if (state.walkActive) {
    const w = motionClock * 5.2;
    py += Math.abs(Math.sin(w)) * 0.022;
    px += Math.sin(w) * 0.015;
    rz += Math.sin(w) * 0.042;
    ry += Math.cos(w) * 0.065;
    if (Math.sin(w) * Math.sin(w - dt * 5.2) <= 0) {
      const sideSign = Math.cos(w) >= 0 ? 1 : -1;
      physics.applyPelvicImpulse(sideSign * 0.28, 0.62, -0.14);
    }
  }

  if (state.shakeActive) {
    const w = motionClock * 21.5;
    py += Math.sin(w) * 0.022;
    pz += Math.cos(w) * 0.015;
    rx += Math.sin(w) * 0.095;
    rz += Math.sin(w * 0.5) * 0.036;
  }

  if (dt > 1e-4) {
    const vx = (px - prevPelvisPos.x) / dt;
    const vy = (py - prevPelvisPos.y) / dt;
    const vz = (pz - prevPelvisPos.z) / dt;
    const ax = THREE.MathUtils.clamp((vx - prevPelvisVel.x) / dt, -26, 26);
    const ay = THREE.MathUtils.clamp((vy - prevPelvisVel.y) / dt, -26, 26);
    const az = THREE.MathUtils.clamp((vz - prevPelvisVel.z) / dt, -26, 26);
    prevPelvisPos = { x: px, y: py, z: pz };
    prevPelvisVel = { x: vx, y: vy, z: vz };
    physics.setPelvisMotion({ x: ax, y: ay, z: az }, { x: px, y: py, z: pz, rx, ry, rz });
    if (hairRig) hairRig.update(dt, { x: ax, y: ay, z: az });
  }

  const squeezeTarget = state.squeezeHeld ? 1.0 : 0.0;
  state.squeezeLevel += (squeezeTarget - state.squeezeLevel) * Math.min(1, dt * 11);
  physics.setSqueeze(state.squeezeLevel);

  modelGroup.position.set(px, py, pz);
  modelGroup.rotation.x = rx;
  modelGroup.rotation.z = rz;
  if (spinSpeed > 0.001) {
    modelGroup.rotation.y += dt * spinSpeed;
  } else {
    modelGroup.rotation.y += (ry - modelGroup.rotation.y) * Math.min(1, dt * 8);
  }
}

const scopeCanvas = document.getElementById('scope-canvas');
const scopeCtx = scopeCanvas.getContext('2d');
const HISTORY_LEN = 160;
const histL = new Float32Array(HISTORY_LEN);
const histR = new Float32Array(HISTORY_LEN);
let histPtr = 0;

const elEnergy = document.getElementById('val-energy');
const elDisp = document.getElementById('val-disp');
const elStrain = document.getElementById('val-strain');

function updateTelemetryHUD(t) {
  histL[histPtr] = t.leftLobeZMm + t.leftLobeYMm * 0.5;
  histR[histPtr] = t.rightLobeZMm + t.rightLobeYMm * 0.5;
  histPtr = (histPtr + 1) % HISTORY_LEN;

  elEnergy.textContent = `${t.kineticEnergyMJ.toFixed(1)} mJ`;
  elDisp.textContent = `${t.peakDisplacementMm.toFixed(1)} mm`;
  elStrain.textContent = `${t.peakStrainPct.toFixed(0)}%`;

  const w = scopeCanvas.width;
  const h = scopeCanvas.height;
  scopeCtx.clearRect(0, 0, w, h);

  scopeCtx.strokeStyle = 'rgba(255,255,255,0.08)';
  scopeCtx.lineWidth = 1;
  scopeCtx.beginPath();
  scopeCtx.moveTo(0, h * 0.5);
  scopeCtx.lineTo(w, h * 0.5);
  scopeCtx.stroke();

  const drawTrace = (arr, color) => {
    scopeCtx.strokeStyle = color;
    scopeCtx.lineWidth = 1.6;
    scopeCtx.beginPath();
    for (let i = 0; i < HISTORY_LEN; i++) {
      const idx = (histPtr + i) % HISTORY_LEN;
      const x = (i / (HISTORY_LEN - 1)) * w;
      const y = h * 0.5 - THREE.MathUtils.clamp(arr[idx] / 24, -1, 1) * (h * 0.42);
      if (i === 0) scopeCtx.moveTo(x, y);
      else scopeCtx.lineTo(x, y);
    }
    scopeCtx.stroke();
  };

  drawTrace(histL, '#f08a6c');
  drawTrace(histR, '#6cb8f0');
}

// ---------------------------------------------------------------------------
// 8. UI Event Wiring (Music Tracks, Party, Sandbox, Physics)
// ---------------------------------------------------------------------------
const SLIDERS = [
  { id: 'sl-stiffness', param: 'stiffness', fmt: (v) => `${v.toFixed(2)}×` },
  { id: 'sl-damping', param: 'damping', fmt: (v) => `${v.toFixed(2)}×` },
  { id: 'sl-wave', param: 'waveSpeed', fmt: (v) => `${v.toFixed(2)}×` },
  { id: 'sl-mass', param: 'mass', fmt: (v) => `${v.toFixed(2)} kg` },
  { id: 'sl-poisson', param: 'poissonBulge', fmt: (v) => `${v.toFixed(2)}` },
  { id: 'sl-gravity', param: 'gravitySag', fmt: (v) => `${v.toFixed(2)} g` },
  { id: 'sl-coupling', param: 'coupling', fmt: (v) => `${Math.round(v * 100)}%` },
  { id: 'sl-blush', param: 'blushSensitivity', fmt: (v) => `${Math.round(v * 100)}%` },
];

function syncSliderUI(input, fmt) {
  input.style.setProperty('--attr-min', input.min || '0');
  input.style.setProperty('--attr-max', input.max || '100');
  input.style.setProperty('--control-value', input.value);
  const out = document.getElementById(`${input.id}-val`);
  const formatted = fmt(parseFloat(input.value));
  if (out) out.textContent = formatted;
  input.setAttribute('aria-valuetext', formatted);
}

function syncAllSlidersFromPhysics() {
  if (!physics) return;
  for (const cfg of SLIDERS) {
    const el = document.getElementById(cfg.id);
    if (!el) continue;
    el.value = String(physics.params[cfg.param]);
    syncSliderUI(el, cfg.fmt);
  }
}

for (const cfg of SLIDERS) {
  const el = document.getElementById(cfg.id);
  if (!el) continue;
  el.addEventListener('input', () => {
    const val = parseFloat(el.value);
    physics.setParam(cfg.param, val);
    syncSliderUI(el, cfg.fmt);
    document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
  });
}

// Music controls sync
const btnMusicPlay = document.getElementById('btn-music-play');
const btnMusicMute = document.getElementById('btn-music-mute');
const btnImmersiveMusic = document.getElementById('btn-immersive-music');
const slMusicVol = document.getElementById('sl-music-vol');
syncSliderUI(slMusicVol, (v) => `${Math.round(v * 100)}%`);

function syncMusicButtons() {
  const activePlaying = partyMusic.playing && !partyMusic.muted;
  btnMusicPlay.textContent = activePlaying ? '🔊 Acid: ON' : '🔊 Acid: Off';
  btnMusicPlay.classList.toggle('active', activePlaying);
  btnMusicPlay.setAttribute('aria-pressed', String(activePlaying));

  btnMusicMute.classList.toggle('active', !activePlaying);
  btnMusicMute.textContent = activePlaying ? 'Mute' : 'Play';

  if (btnImmersiveMusic) {
    btnImmersiveMusic.textContent = activePlaying ? '🔊' : '🔇';
    btnImmersiveMusic.title = activePlaying ? 'Mute music (Key M)' : 'Play music (Key M)';
  }

  document.querySelectorAll('[data-track]').forEach((b) => {
    const isSel = b.dataset.track === partyMusic.trackId;
    b.classList.toggle('active', isSel);
    b.setAttribute('aria-pressed', String(isSel));
  });
  document.querySelectorAll('[data-track-card]').forEach((b) => {
    b.classList.toggle('active', b.dataset.trackCard === partyMusic.trackId && activePlaying);
  });
}

function toggleMusicPlayback() {
  unlockAudioEngines();
  if (partyMusic.playing && !partyMusic.muted) {
    partyMusic.setMuted(true);
  } else {
    partyMusic.setMuted(false);
    partyMusic.start();
  }
  syncMusicButtons();
}

function selectMusicTrack(trackId) {
  unlockAudioEngines();
  attract.trackTimer = 0;
  partyMusic.setTrack(trackId);
  partyMusic.setMuted(false);
  partyMusic.start();
  syncMusicButtons();
}

btnMusicPlay.addEventListener('click', toggleMusicPlayback);
btnMusicMute.addEventListener('click', toggleMusicPlayback);
btnImmersiveMusic?.addEventListener('click', toggleMusicPlayback);
document.getElementById('btn-immersive-nexttrack')?.addEventListener('click', () => {
  unlockAudioEngines();
  attract.trackTimer = 0;
  partyMusic.nextTrack();
  partyMusic.setMuted(false);
  partyMusic.start();
  syncMusicButtons();
  updateAttractMarquee();
});

document.querySelectorAll('[data-track]').forEach((b) => {
  b.addEventListener('click', () => selectMusicTrack(b.dataset.track));
});
document.querySelectorAll('[data-track-card]').forEach((b) => {
  b.addEventListener('click', () => selectMusicTrack(b.dataset.trackCard));
});

slMusicVol.addEventListener('input', () => {
  const v = parseFloat(slMusicVol.value);
  partyMusic.setVolume(v);
  syncSliderUI(slMusicVol, (x) => `${Math.round(x * 100)}%`);
});

// Inspector 3 Tabs (Party / Model / Physics)
function activateTab(tabName) {
  document.querySelectorAll('[data-tab]').forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.getElementById('tab-party').hidden = tabName !== 'party';
  document.getElementById('tab-studio').hidden = tabName !== 'studio';
  document.getElementById('tab-physics').hidden = tabName !== 'physics';
}

document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});

// Party Launchers, Round Duration, Hall of Fame & Export
btnPartyToggle.addEventListener('click', startRandomPartyRound);
btnQuickParty.addEventListener('click', startRandomPartyRound);

document.querySelectorAll('[data-duration]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sec = Number(btn.dataset.duration) || 30;
    partyGame.setRoundDuration(sec);
    document.querySelectorAll('[data-duration]').forEach((b) => {
      const isAct = b === btn;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-pressed', String(isAct));
    });
    setPartyButtonLabels(partyGame.active);
    if (!partyGame.active) {
      partyTimeEl.textContent = `${sec.toFixed(1)}s`;
    }
  });
});

function downloadBirthdayKeepsake() {
  const txt = partyGame.exportBirthdayReportText();
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `spanko-birthday-arcade-log-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Generate a sleek 1200x630 neon Spankorium PNG Score Card + viral challenge text!
 */
async function shareScoreCard(entry, btnEl) {
  if (!entry) return;
  const tag = String(entry.initials || arcadeInitials.join('') || 'SPK').toUpperCase().slice(0, 3);
  const scoreNum = Number(entry.score || 0);
  const grade = entry.grade || 'C';
  const title = entry.title || 'VIP GUEST';
  const challenger = entry.modelLabel || 'Random Challenger';
  const combo = entry.bestCombo || 0;
  const panache = entry.panacheCount || 0;

  // Render crisp 1200x630 shareable PNG card
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 630;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 1200, 630);
  bg.addColorStop(0, '#1e081f');
  bg.addColorStop(0.5, '#110614');
  bg.addColorStop(1, '#08040c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 630);

  const glowL = ctx.createRadialGradient(260, 180, 20, 260, 180, 420);
  glowL.addColorStop(0, 'rgba(255, 71, 163, 0.34)');
  glowL.addColorStop(1, 'rgba(255, 71, 163, 0)');
  ctx.fillStyle = glowL;
  ctx.fillRect(0, 0, 1200, 630);

  const glowR = ctx.createRadialGradient(940, 460, 20, 940, 460, 420);
  glowR.addColorStop(0, 'rgba(255, 212, 59, 0.28)');
  glowR.addColorStop(1, 'rgba(255, 212, 59, 0)');
  ctx.fillStyle = glowR;
  ctx.fillRect(0, 0, 1200, 630);

  // Neon card border
  ctx.strokeStyle = 'rgba(255, 212, 59, 0.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, 1144, 574);

  ctx.textAlign = 'center';
  ctx.font = '800 22px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillStyle = '#ff77aa';
  ctx.fillText('💋  THE SPANKORIUM  ·  3D SOFT-BODY PHYSICS ARCADE  💋', 600, 88);

  ctx.font = '900 32px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillStyle = '#ffd43b';
  ctx.fillText(`🏆  ${grade} · ${title}  🏆`, 600, 152);

  ctx.font = '900 132px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255, 212, 59, 0.55)';
  ctx.shadowBlur = 28;
  ctx.fillText(scoreNum.toLocaleString(), 600, 300);
  ctx.shadowBlur = 0;

  ctx.font = '900 54px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillStyle = '#ffd43b';
  ctx.fillText(`[ ${tag} ]`, 600, 384);

  ctx.font = '700 26px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillStyle = '#f2d9e8';
  ctx.fillText(`Challenger: ${challenger}   ·   Best Combo: ×${combo}   ·   ✨ Panache: ${panache}`, 600, 464);

  const siteUrl = window.location.href.split('?')[0];
  ctx.font = '800 22px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillStyle = '#48dbfb';
  ctx.fillText(`CAN YOU BEAT MY SPANK?  →  ${siteUrl}`, 600, 552);

  const shareText = `🏆 [${tag}] scored ${scoreNum.toLocaleString()} PTS (${grade} · ${title}) in 💋 THE SPANKORIUM! Combo ×${combo} · ✨${panache} Panache. Beat my score 👉 ${siteUrl}`;

  let sharedNatively = false;
  try {
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    if (blob && navigator.canShare) {
      const file = new File([blob], `spankorium-score-${tag}.png`, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title: '💋 THE SPANKORIUM', text: shareText, files: [file] });
        sharedNatively = true;
      }
    }
    if (!sharedNatively && blob) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spankorium-score-${tag}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }
  } catch {}

  try {
    await navigator.clipboard?.writeText(shareText);
  } catch {}

  if (btnEl) {
    const prev = btnEl.textContent;
    btnEl.textContent = sharedNatively ? '✅ Shared!' : '✅ Copied + PNG Saved!';
    setTimeout(() => { btnEl.textContent = prev; }, 2200);
  }
}

document.getElementById('modal-share')?.addEventListener('click', (e) => {
  resetRoundModalTimeout();
  const s = partyGame.pendingSummary;
  if (s) shareScoreCard({ ...s, initials: arcadeInitials.join('') }, e.currentTarget);
});
document.getElementById('btn-hof-share')?.addEventListener('click', (e) => {
  const top = partyGame.leaderboard[0];
  if (top) shareScoreCard(top, e.currentTarget);
});

document.getElementById('btn-export-log').addEventListener('click', downloadBirthdayKeepsake);
document.getElementById('btn-hof-export')?.addEventListener('click', downloadBirthdayKeepsake);
document.getElementById('btn-hof-open')?.addEventListener('click', () => openHallOfFame(0, false));
document.getElementById('btn-hof-hud')?.addEventListener('click', () => openHallOfFame(0, false));
document.getElementById('btn-immersive-crown')?.addEventListener('click', () => openHallOfFame(0, false));
document.getElementById('btn-hof-close')?.addEventListener('click', closeHallOfFame);
document.getElementById('btn-hof-dismiss')?.addEventListener('click', closeHallOfFame);
document.getElementById('btn-hof-play')?.addEventListener('click', () => {
  closeHallOfFame();
  startRandomPartyRound();
});
hofModal?.addEventListener('click', (e) => {
  if (e.target === hofModal) closeHallOfFame();
});

document.getElementById('btn-clear-board').addEventListener('click', () => partyGame.clearLeaderboard());
document.getElementById('btn-clear-log').addEventListener('click', () => partyGame.clearLog());

// --- Parallel Webcam Dough / Clothes Controller Wiring ---
const webcamDock = document.getElementById('webcam-dock');
const webcamCanvas = document.getElementById('webcam-canvas');
const webcamStatusEl = document.getElementById('webcam-status');
const camMeterFill = document.getElementById('cam-meter-fill');
const btnWebcamToggle = document.getElementById('btn-webcam-toggle');
const btnCamPip = document.getElementById('btn-cam-pip');
const btnCamPower = document.getElementById('btn-cam-power');
const btnCamClose = document.getElementById('btn-cam-close');
const selWebcamDevice = document.getElementById('webcam-device');

function setWebcamPipCompact(compact) {
  webcamDock.classList.toggle('pip-compact', !!compact);
  if (btnCamPip) {
    btnCamPip.textContent = compact ? '⚙' : '▾';
    btnCamPip.title = compact ? 'Expand calibration sliders' : 'Collapse to corner PiP';
  }
}

const webcamController = new WebcamSpankController({
  previewCanvas: webcamCanvas,
  onSpank: ({ u, v, vx, vy, momentum, swipeSpeedPx }) => {
    exitAttractMode();
    const hit = mapWebcamUVTo3DHit(u, v);
    if (!hit) return;
    const tanVel = [
      THREE.MathUtils.clamp(vx * 0.42, -2.0, 2.0),
      THREE.MathUtils.clamp(-vy * 0.42, -2.0, 2.0),
      0,
    ];
    executeSpankStrike(hit, tanVel, momentum, swipeSpeedPx);
  },
  onTelemetry: ({ momentum, trackU, trackV, trackKind }) => {
    camMeterFill.style.width = `${Math.round(momentum * 100)}%`;
    // Optionally auto-match 3D arena implement 1-to-1 from live camera bounding-box classification!
    if (webcamController.config.autoImplement && trackKind && implementRig.type !== 'none') {
      if (trackKind in IMPLEMENT_TYPES && implementRig.type !== trackKind) {
        setActiveImplement(trackKind, false);
      }
    }
    // Live camera-tracked 3D Whip / Flog / Paddle / Hand hovering over the exact cheek zone!
    if (trackU !== null && trackV !== null && !attract.active) {
      const hit = mapWebcamUVTo3DHit(trackU, trackV);
      if (hit) {
        const worldNrm = hit.localNormal.clone().transformDirection(modelGroup.matrixWorld).normalize();
        implementRig.setHoverTarget(hit.worldPoint, worldNrm, momentum, true);
      }
    }
  },
  onStatus: (msg, isErr) => {
    webcamStatusEl.textContent = msg;
    webcamStatusEl.classList.toggle('error', !!isErr);
  },
});

const immersiveCamDot = document.getElementById('immersive-cam-dot');
const btnPartyWebcam = document.getElementById('btn-party-webcam');
const btnImmersiveCam = document.getElementById('btn-immersive-cam');

function syncWebcamUI() {
  const on = webcamController.active;
  btnWebcamToggle.textContent = on ? '🎥 Cam: LIVE' : '🎥 Dough-Cam';
  btnWebcamToggle.classList.toggle('active', on);
  btnWebcamToggle.setAttribute('aria-pressed', String(on));
  if (btnPartyWebcam) {
    btnPartyWebcam.textContent = on ? '🎥 Dough-Cam: LIVE (C)' : '🎥 Dough-Cam: Off (C)';
    btnPartyWebcam.style.borderColor = on ? '#48dbfb' : 'rgba(72,219,251,0.48)';
  }
  if (btnImmersiveCam) {
    btnImmersiveCam.textContent = on ? '🎥 Dock' : '🎥 Cam';
  }
  btnCamPower.textContent = on ? 'Stop' : 'Start';
  if (immersiveCamDot) immersiveCamDot.hidden = !on;
}

const CAM_STORAGE_KEY = 'spankorium_public_cam_v1';
let savedCamDeviceId = '';

function saveWebcamSettings() {
  try {
    localStorage.setItem(
      CAM_STORAGE_KEY,
      JSON.stringify({
        ...webcamController.config,
        deviceId: selWebcamDevice.value || savedCamDeviceId || '',
      })
    );
  } catch {}
}

function loadWebcamSettings() {
  try {
    const raw = localStorage.getItem(CAM_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    savedCamDeviceId = typeof saved.deviceId === 'string' ? saved.deviceId : '';
    for (const key of Object.keys(webcamController.config)) {
      if (key in saved) webcamController.setConfig(key, saved[key]);
    }
  } catch {}
}

loadWebcamSettings();

async function populateCameraList() {
  const cams = await webcamController.listCameras();
  if (!cams.length) return;
  const prev = selWebcamDevice.value || savedCamDeviceId;
  selWebcamDevice.innerHTML = cams
    .map((c, idx) => `<option value="${escapeHtml(c.deviceId)}">${escapeHtml(c.label || `Camera ${idx + 1}`)}</option>`)
    .join('');
  if (prev && cams.some((c) => c.deviceId === prev)) {
    selWebcamDevice.value = prev;
  }
}

async function toggleWebcamController(openDockOnly = false) {
  if (webcamController.active && !openDockOnly) {
    webcamController.stop();
    webcamDock.hidden = true;
    webcamStatusEl.textContent = 'Webcam stopped.';
    camMeterFill.style.width = '0%';
    syncWebcamUI();
    return;
  }
  webcamDock.hidden = false;
  if (document.body.classList.contains('immersive')) {
    setWebcamPipCompact(true);
  }
  const targetDev = selWebcamDevice.value || savedCamDeviceId || '';
  let ok = await webcamController.start(targetDev);
  // If saved external camera was unplugged, fall back gracefully to default webcam!
  if (!ok && targetDev) {
    savedCamDeviceId = '';
    ok = await webcamController.start('');
  }
  if (ok) {
    await populateCameraList();
    saveWebcamSettings();
  }
  syncWebcamUI();
}

btnCamPip?.addEventListener('click', () => {
  setWebcamPipCompact(!webcamDock.classList.contains('pip-compact'));
});

const btnCamFlipQuick = document.getElementById('btn-cam-flip-quick');
function syncQuickFlipBtn() {
  if (!btnCamFlipQuick) return;
  const on = !!webcamController.config.flipY;
  btnCamFlipQuick.style.borderColor = on ? '#48dbfb' : '';
  btnCamFlipQuick.style.color = on ? '#8ce8ff' : '';
  btnCamFlipQuick.title = on ? 'Upside Down: ON (click to flip right-side up)' : 'Upside Down: OFF (click to flip upside down)';
}
syncQuickFlipBtn();
btnCamFlipQuick?.addEventListener('click', () => {
  const next = !webcamController.config.flipY;
  webcamController.setConfig('flipY', next);
  const chk = document.getElementById('chk-cam-flipy');
  if (chk) chk.checked = next;
  syncQuickFlipBtn();
  saveWebcamSettings();
});

// 3D Virtual Arena Implement Selector (Whip / Flogger / Paddle / Hand / Off)
const btnImmersiveImplement = document.getElementById('btn-immersive-implement');
const IMPLEMENT_CYCLE = ['whip', 'flogger', 'paddle', 'hand'];
let lastNonHandImplement = 'whip';

function setActiveImplement(typeId, rememberNonHand = true) {
  if (rememberNonHand && typeId !== 'hand' && typeId !== 'none') {
    lastNonHandImplement = typeId;
  }
  implementRig.setType(typeId);
  document.querySelectorAll('[data-implement]').forEach((b) => {
    const isAct = b.dataset.implement === typeId;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-pressed', String(isAct));
  });
  if (btnImmersiveImplement) {
    const cfg = IMPLEMENT_TYPES[typeId] || IMPLEMENT_TYPES.whip;
    btnImmersiveImplement.textContent = cfg.label;
  }
}

document.querySelectorAll('[data-implement]').forEach((btn) => {
  btn.addEventListener('click', () => setActiveImplement(btn.dataset.implement));
});

btnImmersiveImplement?.addEventListener('click', () => {
  const curIdx = IMPLEMENT_CYCLE.indexOf(implementRig.type);
  const nextType = IMPLEMENT_CYCLE[(curIdx + 1) % IMPLEMENT_CYCLE.length];
  setActiveImplement(nextType);
});

btnWebcamToggle.addEventListener('click', () => toggleWebcamController(false));
btnPartyWebcam?.addEventListener('click', () => toggleWebcamController(false));
btnImmersiveCam?.addEventListener('click', () => {
  if (webcamController.active) {
    webcamDock.hidden = !webcamDock.hidden;
  } else {
    toggleWebcamController(true);
  }
});
btnCamPower.addEventListener('click', async () => {
  if (webcamController.active) {
    webcamController.stop();
    webcamStatusEl.textContent = 'Camera paused (click Start to resume).';
    camMeterFill.style.width = '0%';
  } else {
    const ok = await webcamController.start(selWebcamDevice.value);
    if (ok) await populateCameraList();
  }
  syncWebcamUI();
});
btnCamClose.addEventListener('click', () => {
  webcamDock.hidden = true;
});
selWebcamDevice.addEventListener('change', async () => {
  savedCamDeviceId = selWebcamDevice.value;
  saveWebcamSettings();
  if (webcamController.active) {
    await webcamController.start(selWebcamDevice.value);
    syncWebcamUI();
  }
});

// Webcam Calibration Sliders (restored from localStorage on refresh!)
const CAM_SLIDERS = [
  { id: 'sl-cam-sens', key: 'sensitivity', fmt: (v) => `${v.toFixed(2)}×` },
  { id: 'sl-cam-strict', key: 'strictness', fmt: (v) => `${v.toFixed(2)}×` },
  { id: 'sl-cam-scale', key: 'roiScale', fmt: (v) => `${Math.round(v * 100)}%` },
  { id: 'sl-cam-y', key: 'roiCenterY', fmt: (v) => `${Math.round(v * 100)}%` },
  { id: 'sl-cam-x', key: 'roiCenterX', fmt: (v) => `${Math.round(v * 100)}%` },
];
for (const cfg of CAM_SLIDERS) {
  const el = document.getElementById(cfg.id);
  if (!el) continue;
  el.value = String(webcamController.config[cfg.key]);
  syncSliderUI(el, cfg.fmt);
  el.addEventListener('input', () => {
    const val = parseFloat(el.value);
    webcamController.setConfig(cfg.key, val);
    syncSliderUI(el, cfg.fmt);
    saveWebcamSettings();
  });
}

const CAM_CHECKS = [
  { id: 'chk-cam-body', key: 'bodyFilter' },
  { id: 'chk-cam-autoimp', key: 'autoImplement' },
  { id: 'chk-cam-mirror', key: 'mirrorX' },
  { id: 'chk-cam-flipy', key: 'flipY' },
  { id: 'chk-cam-shake', key: 'shakeReject' },
  { id: 'chk-cam-mic', key: 'micSync', restartCam: true },
];
for (const chk of CAM_CHECKS) {
  const el = document.getElementById(chk.id);
  if (!el) continue;
  el.checked = !!webcamController.config[chk.key];
  el.addEventListener('change', async (e) => {
    webcamController.setConfig(chk.key, e.target.checked);
    if (chk.key === 'flipY') syncQuickFlipBtn();
    saveWebcamSettings();
    if (chk.restartCam && webcamController.active) {
      await webcamController.start(selWebcamDevice.value || savedCamDeviceId);
      syncWebcamUI();
    }
  });
}

// Sandbox Models / Shapes / Underwear
document.querySelectorAll('[data-model]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.model;
    if (id === state.modelId) return;
    state.modelId = id;
    scheduleFigureRebuild({ applyModelDefaults: true, impulseOnReady: true });
  });
});

document.querySelectorAll('[data-shape]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.shape;
    if (id === state.bottomShapeId) return;
    state.bottomShapeId = id;
    scheduleFigureRebuild({ applyModelDefaults: false, impulseOnReady: true });
  });
});

const slVolume = document.getElementById('sl-volume');
syncSliderUI(slVolume, (v) => `${v.toFixed(2)}×`);
let volumeTimer = null;
slVolume.addEventListener('input', () => {
  const val = parseFloat(slVolume.value);
  syncSliderUI(slVolume, (v) => `${v.toFixed(2)}×`);
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => {
    if (Math.abs(val - state.bottomScale) > 0.005) {
      state.bottomScale = val;
      scheduleFigureRebuild({ applyModelDefaults: false, impulseOnReady: true });
    }
  }, 110);
});

document.querySelectorAll('[data-underwear]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.underwear;
    state.underwearId = id;
    syncStudioButtons();
    if (underwearRig && physics) {
      const cfg = underwearRig.setStyle(id);
      physics.setGarmentSupport(cfg.stiffnessMul, cfg.dampingMul);
      syncUnderwearVisibility();
      underwearRig.updateFromPhysics(physics);
    }
    updateSummaryBadge();
  });
});

document.querySelectorAll('[data-color]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.underwearColor = btn.dataset.color;
    syncStudioButtons();
    if (underwearRig) underwearRig.setColor(state.underwearColor);
  });
});

document.getElementById('chk-top').addEventListener('change', (e) => {
  state.showTop = e.target.checked;
  if (underwearRig) underwearRig.setShowTop(state.showTop);
});

document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    physics.setPreset(btn.dataset.preset);
    syncAllSlidersFromPhysics();
    document.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.querySelectorAll('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.tool = btn.dataset.tool;
    document.querySelectorAll('[data-tool]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  });
});

document.querySelectorAll('[data-viz]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = Number(btn.dataset.viz);
    state.vizMode = mode;
    shaderUniforms.uVizMode.value = mode;
    const isDebug = mode === 3;
    if (wireMesh) wireMesh.visible = isDebug;
    debugGroup.visible = isDebug;
    skinMaterial.transparent = isDebug;
    skinMaterial.opacity = isDebug ? 0.72 : 1.0;
    skinMaterial.needsUpdate = true;
    syncUnderwearVisibility();

    document.querySelectorAll('[data-viz]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  });
});

document.getElementById('btn-hop').addEventListener('click', () => {
  state.hopTimer = 0;
  physics.applyPelvicImpulse(0, -0.75, 0.15);
});

const btnWalk = document.getElementById('btn-walk');
const btnShake = document.getElementById('btn-shake');

btnWalk.addEventListener('click', () => {
  state.walkActive = !state.walkActive;
  if (state.walkActive) {
    state.shakeActive = false;
    btnShake.classList.remove('active');
    btnShake.setAttribute('aria-pressed', 'false');
  }
  btnWalk.classList.toggle('active', state.walkActive);
  btnWalk.setAttribute('aria-pressed', String(state.walkActive));
});

btnShake.addEventListener('click', () => {
  state.shakeActive = !state.shakeActive;
  if (state.shakeActive) {
    state.walkActive = false;
    btnWalk.classList.remove('active');
    btnWalk.setAttribute('aria-pressed', 'false');
  }
  btnShake.classList.toggle('active', state.shakeActive);
  btnShake.setAttribute('aria-pressed', String(state.shakeActive));
});

document.getElementById('btn-reset').addEventListener('click', () => {
  state.walkActive = false;
  state.shakeActive = false;
  state.hopTimer = -1;
  btnWalk.classList.remove('active');
  btnShake.classList.remove('active');
  btnWalk.setAttribute('aria-pressed', 'false');
  btnShake.setAttribute('aria-pressed', 'false');
  physics.reset();
});

const CAMERA_VIEWS = {
  threeQuarter: { pos: new THREE.Vector3(0.40, -0.02, 1.12), target: new THREE.Vector3(0, -0.06, 0.02) },
  rear: { pos: new THREE.Vector3(0.0, -0.02, 1.16), target: new THREE.Vector3(0, -0.06, 0.02) },
  profile: { pos: new THREE.Vector3(1.12, -0.04, 0.14), target: new THREE.Vector3(0, -0.06, 0.03) },
  fullRear: { pos: new THREE.Vector3(0.36, 0.04, 3.18), target: new THREE.Vector3(0, -0.02, 0.0) },
  fullFront: { pos: new THREE.Vector3(-0.36, 0.04, -3.18), target: new THREE.Vector3(0, -0.02, 0.0) },
};

document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = CAMERA_VIEWS[btn.dataset.cam];
    if (view) state.cameraLerp = { pos: view.pos.clone(), target: view.target.clone(), t: 0 };
  });
});

document.getElementById('chk-turntable').addEventListener('change', (e) => { state.turntable = e.target.checked; });
document.getElementById('chk-audio').addEventListener('change', (e) => { audio.enabled = e.target.checked; });
document.getElementById('chk-vocals').addEventListener('change', (e) => { audio.vocalsEnabled = e.target.checked; });
document.getElementById('chk-attract').addEventListener('change', (e) => {
  attract.enabled = e.target.checked;
  if (!attract.enabled) exitAttractMode();
});
document.getElementById('btn-trigger-attract').addEventListener('click', () => {
  if (attract.active) {
    exitAttractMode();
    return;
  }
  attract.enabled = true;
  const chkA = document.getElementById('chk-attract');
  if (chkA) chkA.checked = true;
  if (!partyMusic.muted && !partyMusic.playing) {
    partyMusic.start();
    syncMusicButtons();
  }
  enterAttractMode();
});

// Wake Spankorium Attract Mode ONLY on intentional canvas interaction or non-view-toggle clicks!
// Moving the mouse or toggling Immersive/Fullscreen/Music keeps the club dance rolling uninterrupted!
renderer.domElement.addEventListener('pointerdown', () => {
  exitAttractMode();
}, { passive: true });
window.addEventListener('pointermove', (e) => {
  if (!attract.active && Math.hypot(e.clientX - attract.lastWakeX, e.clientY - attract.lastWakeY) > 28) {
    attract.lastWakeX = e.clientX;
    attract.lastWakeY = e.clientY;
    attract.lastActivityMs = performance.now();
  }
}, { passive: true });
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F' || e.key === 'i' || e.key === 'I' || e.key === 'Escape') return;
  if (!attract.active) attract.lastActivityMs = performance.now();
}, { passive: true });

const inspectorEl = document.getElementById('inspector');
document.getElementById('btn-collapse').addEventListener('click', () => inspectorEl.classList.add('collapsed'));
document.getElementById('btn-expand').addEventListener('click', () => inspectorEl.classList.remove('collapsed'));

// --- 20-Second Initial Settings Auto-Immersive Countdown ---
const settingsTimerPill = document.getElementById('settings-timer-pill');
const settingsTimerSec = document.getElementById('settings-timer-sec');
const settingsTimerFill = document.getElementById('settings-timer-fill');
const btnTimerHold = document.getElementById('btn-timer-hold');
const btnTimerNow = document.getElementById('btn-timer-now');

const settingsCountdown = {
  duration: 20.0,
  remaining: 20.0,
  held: false,
};

function resetSettingsCountdown() {
  if (!settingsCountdown.held) {
    settingsCountdown.remaining = settingsCountdown.duration;
  }
}

function stepSettingsCountdown(dt) {
  if (!settingsTimerPill) return;
  const inImmersive = document.body.classList.contains('immersive');
  if (inImmersive || partyGame.active || preRoundCountdownActive || roundModal.open || hofModal?.open) {
    settingsTimerPill.hidden = true;
    return;
  }

  settingsTimerPill.hidden = false;
  if (!settingsCountdown.held) {
    settingsCountdown.remaining = Math.max(0, settingsCountdown.remaining - dt);
  }
  const pct = (settingsCountdown.remaining / settingsCountdown.duration) * 100;
  settingsTimerFill.style.width = `${pct.toFixed(1)}%`;
  settingsTimerSec.textContent = settingsCountdown.held
    ? 'HELD'
    : `${Math.ceil(settingsCountdown.remaining)}s`;

  if (!settingsCountdown.held && settingsCountdown.remaining <= 0) {
    // Auto-launch into sexy Immersive Spankorium Action + Attract Dance!
    setImmersiveMode(true);
    if (attract.enabled && !attract.active) {
      enterAttractMode();
    }
    settingsCountdown.remaining = settingsCountdown.duration;
  }
}

btnTimerHold.addEventListener('click', () => {
  settingsCountdown.held = !settingsCountdown.held;
  btnTimerHold.textContent = settingsCountdown.held ? 'Resume' : 'Hold';
});

btnTimerNow.addEventListener('click', () => {
  unlockAudioEngines();
  settingsCountdown.held = false;
  btnTimerHold.textContent = 'Hold';
  setImmersiveMode(true);
  if (attract.enabled && !attract.active) enterAttractMode();
});

// Interacting with inspector/dock controls gently resets the 20s settings timer
document.querySelectorAll('.inspector, .webcam-dock, .hud-bottom, .hud-top-left').forEach((panel) => {
  panel.addEventListener('pointerdown', resetSettingsCountdown, { passive: true });
  panel.addEventListener('input', resetSettingsCountdown, { passive: true });
});

// --- Immersive Action-Only Mode (Zero Clutter, Pure Action!) ---
const btnImmersive = document.getElementById('btn-immersive');
const btnExitImmersive = document.getElementById('btn-exit-immersive');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnImmersiveStart = document.getElementById('btn-immersive-start');

function setImmersiveMode(on) {
  document.body.classList.toggle('immersive', !!on);
  btnImmersive.classList.toggle('active', !!on);
  btnImmersive.setAttribute('aria-pressed', String(!!on));
  if (on) {
    if (webcamController.active) {
      webcamDock.hidden = false;
      setWebcamPipCompact(true);
    }
  } else {
    setWebcamPipCompact(false);
    settingsCountdown.remaining = settingsCountdown.duration;
  }
}

btnImmersive.addEventListener('click', () => {
  setImmersiveMode(!document.body.classList.contains('immersive'));
});
btnExitImmersive.addEventListener('click', () => {
  setImmersiveMode(false);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
btnImmersiveStart.addEventListener('click', () => startRandomPartyRound());
btnFullscreen.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

window.addEventListener('keydown', (e) => {
  if (roundModal.open || e.target.tagName === 'INPUT') return;
  if (hofModal?.open) {
    if (e.key === 'l' || e.key === 'L' || e.key === 'Escape') {
      e.preventDefault();
      closeHallOfFame();
    }
    return;
  }
  if (e.key === 'l' || e.key === 'L') {
    e.preventDefault();
    openHallOfFame(0, false);
    return;
  }
  if (e.key === 'm' || e.key === 'M') {
    e.preventDefault();
    toggleMusicPlayback();
    return;
  }
  if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    document.getElementById('btn-immersive-nexttrack')?.click();
    return;
  }
  if (e.key === 'c' || e.key === 'C') {
    e.preventDefault();
    if (webcamController.active) {
      webcamDock.hidden = !webcamDock.hidden;
    } else {
      toggleWebcamController(true);
    }
    return;
  }
  if (e.key === 'w' || e.key === 'W') {
    e.preventDefault();
    const curIdx = IMPLEMENT_CYCLE.indexOf(implementRig.type);
    setActiveImplement(IMPLEMENT_CYCLE[(curIdx + 1) % IMPLEMENT_CYCLE.length]);
    return;
  }
  if (e.key === 'Escape' && document.body.classList.contains('immersive')) {
    setImmersiveMode(false);
    return;
  }
  if (e.key === 'f' || e.key === 'F' || e.key === 'i' || e.key === 'I') {
    setImmersiveMode(!document.body.classList.contains('immersive'));
    return;
  }
  if (e.key === '1') document.querySelector('[data-tool="slap"]')?.click();
  if (e.key === '2') document.querySelector('[data-tool="poke"]')?.click();
  if (e.key === '3') document.querySelector('[data-tool="grab"]')?.click();
  if (e.key === '4') document.querySelector('[data-tool="squeeze"]')?.click();
  if (e.code === 'Space') {
    e.preventDefault();
    document.getElementById('btn-hop')?.click();
  }
  if (e.key === 'r' || e.key === 'R') document.getElementById('btn-reset')?.click();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------------------
// 9. Main Simulation & Render Loop
// ---------------------------------------------------------------------------
function updateDebugRig() {
  if (!debugGroup.visible || !meshData || !physics) return;
  const cL = meshData.lobeCenters.left;
  const cR = meshData.lobeCenters.right;
  const lL = physics.lobeL;
  const lR = physics.lobeR;

  lobeLMarker.position.set(cL[0] + lL.x, cL[1] + lL.y, cL[2] + lL.z);
  lobeRMarker.position.set(cR[0] + lR.x, cR[1] + lR.y, cR[2] + lR.z);

  const vL = new THREE.Vector3(lL.vx, lL.vy, lL.vz);
  const lenL = vL.length();
  arrowL.position.copy(lobeLMarker.position);
  if (lenL > 0.01) {
    arrowL.visible = true;
    arrowL.setDirection(vL.normalize());
    arrowL.setLength(Math.min(0.18, lenL * 0.22), 0.022, 0.012);
  } else {
    arrowL.visible = false;
  }

  const vR = new THREE.Vector3(lR.vx, lR.vy, lR.vz);
  const lenR = vR.length();
  arrowR.position.copy(lobeRMarker.position);
  if (lenR > 0.01) {
    arrowR.visible = true;
    arrowR.setDirection(vR.normalize());
    arrowR.setLength(Math.min(0.18, lenR * 0.22), 0.022, 0.012);
  } else {
    arrowR.visible = false;
  }
}

// Initial randomized figure on startup so you never know if you open on a guy or a gyal!
const initialPick = pickRandomChallenger(BODY_MODELS, BOTTOM_SHAPES, UNDERWEAR_COLORS);
state.modelId = initialPick.modelId;
state.bottomShapeId = initialPick.bottomShapeId;
state.bottomScale = initialPick.bottomScale;
state.underwearId = initialPick.underwearId;
state.underwearColor = initialPick.underwearColor;
state.showTop = initialPick.showTop;

loadFigure({ applyModelDefaults: false, impulseOnReady: false });
renderLeaderboard();
renderSpankLog();
syncMusicButtons();

// Default straight into Immersive Party Mode + Dancing + 3D Hall of Fame!
// (On public web, Dough-Cam starts on 1-click via 🎥 Cam / Key C so visitors aren't hit by an instant permission popup!)
setImmersiveMode(true);
enterAttractMode();

let lastTime = performance.now();
let hudAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  if (state.cameraLerp) {
    state.cameraLerp.t += dt * 4.5;
    const k = 1 - Math.exp(-dt * 8);
    camera.position.lerp(state.cameraLerp.pos, k);
    controls.target.lerp(state.cameraLerp.target, k);
    if (state.cameraLerp.t >= 1.2) state.cameraLerp = null;
  }

  if (hoverRing.scale.x > 1.005) {
    hoverRing.scale.setScalar(1 + (hoverRing.scale.x - 1) * Math.exp(-dt * 12));
  }

  // Step party arcade engine & update BOTH primary target + rare red-cross hazard on skin & underwear!
  partyGame.step(dt);
  const targetState = partyGame.getTargetShaderState();

  const p = targetState.primary;
  if (p && p.center) {
    shaderUniforms.uTargetCenter.value.set(p.center.x, p.center.y, p.center.z);
    shaderUniforms.uTargetRadius.value = p.radius;
    shaderUniforms.uTargetPulse.value = p.pulse;
    shaderUniforms.uTargetColor.value.setHex(p.color);
  } else {
    shaderUniforms.uTargetPulse.value = 0;
  }

  const h = targetState.hazard;
  if (h && h.center) {
    shaderUniforms.uHazardCenter.value.set(h.center.x, h.center.y, h.center.z);
    shaderUniforms.uHazardRadius.value = h.radius;
    shaderUniforms.uHazardPulse.value = h.pulse;
  } else {
    shaderUniforms.uHazardPulse.value = 0;
  }

  if (underwearRig) underwearRig.setTargetHighlight(targetState);
  updateWorldTargetLabels(targetState);

  if (webcamController.active) {
    webcamController.setPartyHighlight(
      p
        ? {
            targetZoneId: p.zone?.id || null,
            targetColor: p.tier?.cssColor || '#ffa94d',
            targetLabel: p.tier?.label || '',
            hazardZoneId: h?.zone?.id || null,
          }
        : null
    );
  }

  if (physics) {
    if (idleSpankHintEl) idleSpankHintEl.hidden = !isIdleReadyToStart();
    stepRoundModalTimeout(dt);
    stepSettingsCountdown(dt);
    stepAttractDirector(dt, now);
    updateMotionDrivers(dt);
    animateBerghainCrowd(motionClock);
    stageHofBackdrop.update(dt, attract.active, partyMusic.getBeatPulse());
    impactSparks.step(dt);
    implementRig.step(dt, now);

    // Blazing Gold-Magenta Stage Climax while SPANKO FEVER ×2 is active!
    if (partyGame.active && partyGame.feverTimer > 0) {
      feverLightingActive = true;
      const bp = partyMusic.getBeatPulse();
      const pulseMix = 0.5 + 0.5 * Math.sin(motionClock * 11.0);
      rimLight.color.setHex(pulseMix > 0.5 ? 0xffd43b : 0xff3ea5);
      rimLight.intensity = 2.0 + bp * 1.4;
      underBounceLight.color.setHex(0xffd43b);
      underBounceLight.intensity = 1.2 + bp * 0.9;
      plinthGlowRing.material.color.setHex(pulseMix > 0.5 ? 0xffd43b : 0xff47a3);
    } else if (feverLightingActive && !attract.active) {
      feverLightingActive = false;
      rimLight.color.setHex(0xff5a9c);
      rimLight.intensity = 1.70;
      underBounceLight.color.setHex(0xff8c66);
      underBounceLight.intensity = 0.85;
      plinthGlowRing.material.color.setHex(0xff4d8d);
    }

    physics.step(dt);

    posAttr.needsUpdate = true;
    nrmAttr.needsUpdate = true;
    strainAttr.needsUpdate = true;
    if (physics.blushDirty) {
      blushTex.needsUpdate = true;
      physics.blushDirty = false;
    }

    if (underwearRig) underwearRig.updateFromPhysics(physics);
    updateDebugRig();

    hudAccum += dt;
    if (hudAccum >= 1 / 30) {
      hudAccum = 0;
      updateTelemetryHUD(physics.telemetry);
      if (partyGame.active) updatePartyHUD();
    }
  }

  controls.update();

  // Apply damped micro camera-shake cleanly around render without drifting OrbitControls!
  let sx = 0, sy = 0;
  if (cameraShakeAmp > 0.0004) {
    cameraShakePhase += dt * 78;
    sx = Math.sin(cameraShakePhase * 1.13) * cameraShakeAmp;
    sy = Math.cos(cameraShakePhase * 1.47) * cameraShakeAmp * 0.85;
    camera.position.x += sx;
    camera.position.y += sy;
    cameraShakeAmp *= Math.exp(-dt * 14);
  } else {
    cameraShakeAmp = 0;
  }

  renderer.render(scene, camera);

  if (sx !== 0 || sy !== 0) {
    camera.position.x -= sx;
    camera.position.y -= sy;
  }
}

setTimeout(() => {
  if (physics) physics.applyPelvicImpulse(0, 0.85, -0.18);
}, 260);

requestAnimationFrame(animate);
