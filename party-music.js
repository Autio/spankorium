/**
 * SpankelPartyMusic (v4) — 8 Evolving German Dungeon, 303 Acid, EBM, Dub & Hardgroove Club Tracks
 *
 * Engineered for a 4-hour Spankorium birthday party installation:
 *  - Pure Web Audio API lookahead sequencer (zero external audio files, zero memory leaks)
 *  - 8 distinct club styles (128 BPM sultry EBM -> 148 BPM Tribal Hardgroove Rave!)
 *  - 16-bar evolving macro-arrangements (Groove -> Layer Add -> Pattern B Peak -> Breakdown Tension -> Drop Climax)
 *  - Cross-phrase harmonic & rhythmic variegation so 5-minute stretches stay alive like a live modular DJ set
 *  - True TB-303 pitch-sliding resonant acid, 808 cowbells, tribal hardgroove toms, warehouse dub chords,
 *    noise tension risers, dark concrete dub-echo bus, and Berlin offbeat kick sub-rumble bus
 */

export const MUSIC_TRACKS = [
  { id: 'neon', label: '1 · Berghain Rumble', bpm: 134 },
  { id: 'house', label: '2 · Dungeon 303 Acid', bpm: 138 },
  { id: 'bunker', label: '3 · Acid Bunker 303', bpm: 140 },
  { id: 'schranz', label: '4 · Liquid Schranz 303', bpm: 145 },
  { id: 'arcade', label: '5 · Tresor Strobe', bpm: 142 },
  { id: 'ebm', label: '6 · KitKat Dark EBM', bpm: 128 },
  { id: 'dub', label: '7 · Panorama Dub', bpm: 131 },
  { id: 'groove', label: '8 · Rave Hardgroove', bpm: 148 },
];

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeDistortionCurve(amount = 24) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class SpankelPartyMusic {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.driveNode = null;
    this.acidDrive = null;
    this.rumbleSend = null;
    this.echoSend = null;
    this.noiseBuffer = null;

    this.trackId = 'bunker'; // start straight on heavy German Dungeon Acid!
    this.playing = false;
    this.muted = false;
    this.volume = 0.46;

    this.stepIndex = 0;
    this.phraseIndex = 0; // increments every 16 bars for long-form DJ variegation!
    this.nextNoteTime = 0;
    this.timerId = null;
    this.lastBeatTime = 0;
  }

  getCurrentTrack() {
    return MUSIC_TRACKS.find((t) => t.id === this.trackId) || MUSIC_TRACKS[0];
  }

  getCurrentBpm() {
    return this.getCurrentTrack().bpm;
  }

  /**
   * Returns a smooth [0..1] beat pulse synced to the current techno kick for club dancing & lighting!
   */
  getBeatPulse() {
    const bpm = this.getCurrentBpm();
    const beatSec = 60 / bpm;
    const t = this.ctx ? this.ctx.currentTime : performance.now() / 1000;
    const phase = (t % beatSec) / beatSec;
    return Math.pow(1 - phase, 3.0);
  }

  nextTrack() {
    const idx = MUSIC_TRACKS.findIndex((t) => t.id === this.trackId);
    const next = MUSIC_TRACKS[(idx + 1) % MUSIC_TRACKS.length];
    this.setTrack(next.id);
    return next;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      this.driveNode = ctx.createWaveShaper();
      this.driveNode.curve = makeDistortionCurve(12);
      this.driveNode.oversample = '2x';
      this.driveNode.connect(comp).connect(this.masterGain).connect(ctx.destination);

      // Dedicated crunchy overdrive bus for screeching 303 acid lines!
      this.acidDrive = ctx.createWaveShaper();
      this.acidDrive.curve = makeDistortionCurve(34);
      this.acidDrive.oversample = '2x';
      const acidGain = ctx.createGain();
      acidGain.gain.value = 0.72;
      this.acidDrive.connect(acidGain).connect(this.driveNode);

      // Dark Concrete Warehouse Dub-Echo Bus
      this.echoSend = ctx.createGain();
      this.echoSend.gain.value = 0.36;
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.322;
      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'bandpass';
      echoFilter.frequency.value = 880;
      echoFilter.Q.value = 0.92;
      const echoFb = ctx.createGain();
      echoFb.gain.value = 0.48;

      this.echoSend.connect(delay);
      delay.connect(echoFilter);
      echoFilter.connect(echoFb);
      echoFb.connect(delay);
      echoFilter.connect(this.driveNode);

      // Signature Berlin Offbeat Sub-Rumble Bus
      this.rumbleSend = ctx.createGain();
      this.rumbleSend.gain.value = 0.56;
      const rDelay = ctx.createDelay(0.5);
      rDelay.delayTime.value = 0.108;
      const rLP = ctx.createBiquadFilter();
      rLP.type = 'lowpass';
      rLP.frequency.value = 138;
      rLP.Q.value = 1.9;
      const rFb = ctx.createGain();
      rFb.gain.value = 0.44;

      this.rumbleSend.connect(rDelay);
      rDelay.connect(rLP);
      rLP.connect(rFb);
      rFb.connect(rDelay);
      rLP.connect(this.driveNode);

      const len = ctx.sampleRate * 0.8;
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setTrack(trackId) {
    if (!MUSIC_TRACKS.some((t) => t.id === trackId)) return;
    this.trackId = trackId;
    this.stepIndex = 0;
    this.phraseIndex = 0;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.playing) this.nextNoteTime = ctx.currentTime + 0.04;
      }).catch(() => {});
    }
  }

  start() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.playing) this.nextNoteTime = ctx.currentTime + 0.04;
      }).catch(() => {});
    }
    if (this.playing) {
      if (this.nextNoteTime < ctx.currentTime - 0.12) {
        this.nextNoteTime = ctx.currentTime + 0.04;
      }
      return;
    }
    this.playing = true;
    this.stepIndex = 0;
    this.phraseIndex = 0;
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.timerId = setInterval(() => this._scheduler(), 25);
  }

  stop() {
    this.playing = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  _scheduler() {
    if (!this.playing || !this.ctx) return;
    if (this.ctx.state !== 'running') {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      return;
    }
    if (this.nextNoteTime < this.ctx.currentTime - 0.15) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    }
    const track = this.getCurrentTrack();
    const secPer16th = 60 / track.bpm / 4;

    while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
      this._scheduleStep(this.stepIndex, this.phraseIndex, this.nextNoteTime, secPer16th);
      this.nextNoteTime += secPer16th;
      this.stepIndex++;
      if (this.stepIndex >= 256) {
        // 16 full bars complete -> advance macro DJ phrase!
        this.stepIndex = 0;
        this.phraseIndex = (this.phraseIndex + 1) % 8;
      }
    }
  }

  _scheduleStep(step, phrase, t, stepDur) {
    if (this.muted) return;
    const s16 = step % 16;
    const bar = Math.floor(step / 16); // 0..15 (16-bar macro club arrangement!)

    // Shared 16-bar club arrangement markers:
    //  Bars 0..3:  Lock-in groove
    //  Bars 4..7:  Full layers & percussion
    //  Bars 8..11: Section B variation (higher filter / alternate riff!)
    //  Bar 12:     Mini tension breakdown (kick strips out on alternate phrases!)
    //  Bars 13..15: Climax + Bar 15 pre-drop fill!
    const inSectionB = bar >= 8 && bar <= 11;
    const isBreakdown = bar === 12 && (phrase % 2 === 1 || s16 >= 8);
    const isDropFill = (bar === 7 || bar === 15) && s16 >= 12;

    // Tension riser noise sweep leading into Bar 0 and Bar 8!
    if ((bar === 7 || bar === 15) && s16 === 8) {
      this._riser(t, stepDur * 8, 0.12);
    }

    if (this.trackId === 'neon') {
      this._playBerghainRumble(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    } else if (this.trackId === 'house') {
      this._playDungeonAcid(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    } else if (this.trackId === 'bunker') {
      this._playAcidBunker(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    } else if (this.trackId === 'schranz') {
      this._playLiquidSchranz(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    } else if (this.trackId === 'arcade') {
      this._playTresorStrobe(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    } else if (this.trackId === 'ebm') {
      this._playKitKatEBM(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    } else if (this.trackId === 'dub') {
      this._playPanoramaDub(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    } else {
      this._playRaveHardgroove(s16, bar, phrase, inSectionB, isBreakdown, isDropFill, t, stepDur);
    }
  }

  // ---- Track 1: Berghain Rumble (134 BPM) ----
  _playBerghainRumble(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 168, 41, 0.68, true);
    if (isFill && s16 % 2 === 0) this._snare(t, 0.28 + (s16 - 12) * 0.04);
    if (!isBreak && s16 % 4 === 2) this._hat(t, 0.11, 0.19, 6400);
    else if (bar >= 4 && s16 % 2 === 1) this._hat(t, 0.025, 0.06, 8800);
    if (bar >= 2 && (s16 === 4 || s16 === 12)) this._clap(t, 0.25, 1180);

    const bassA = [28, 0, 28, 29, 0, 28, 31, 0, 28, 0, 28, 29, 31, 0, 29, 28];
    const bassB = [28, 28, 0, 31, 29, 0, 33, 0, 28, 0, 31, 29, 35, 0, 31, 28];
    const bNote = (inB ? bassB : bassA)[s16];
    if (bNote) {
      const cut = 240 + 720 * (0.5 + 0.5 * Math.sin((bar * 16 + s16) * 0.095)) + (inB ? 220 : 0);
      this._synth(t, midiToHz(bNote + 12), dur * 0.86, 'sawtooth', 0.21, cut, 6.2, false);
    }

    // Evolving warehouse chord stabs with phrase transposition!
    if ((bar % 2 === 0 && s16 === 3) || (inB && s16 === 11)) {
      const shift = phrase % 2 === 1 ? 3 : 0;
      const stab = [52 + shift, 55 + shift, 59 + shift, 62 + shift];
      const stabCut = 700 + (bar % 4) * 340;
      this._dubChord(t, stab, dur * 1.4, 0.055, stabCut);
    }
    if (bar >= 4 && (s16 === 6 || s16 === 14)) {
      this._metalPing(t, (bar + phrase) % 2 === 0 ? 540 : 465, 0.07);
    }
  }

  // ---- Track 2: Dungeon 303 Acid (138 BPM) ----
  _playDungeonAcid(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 178, 43, 0.70, true);
    if (isFill && s16 % 2 === 0) this._clap(t, 0.30, 1450 + (s16 - 12) * 180);
    if (!isBreak && (s16 === 4 || s16 === 12)) this._clap(t, 0.30, 1450);
    if (s16 % 4 === 2) this._hat(t, 0.10, 0.19, 7200);
    if (bar >= 4 && s16 % 4 === 3) this._hat(t, 0.032, 0.085, 9400);

    const notesA = [30, 30, 42, 30, 31, 42, 30, 37, 30, 42, 33, 30, 42, 31, 37, 30];
    const notesB = [30, 42, 43, 30, 37, 42, 45, 30, 33, 42, 30, 43, 42, 37, 31, 30];
    const notes = inB || phrase % 3 === 2 ? notesB : notesA;
    const accents = [1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1];
    const slides = [0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0];
    const n = notes[s16];
    const nextN = notes[(s16 + 1) % 16];
    const acc = accents[s16];
    const macroOpen = 0.22 + 0.78 * (0.5 - 0.5 * Math.cos(((bar * 16 + s16) / 256) * Math.PI * 2));
    const cut = 260 + 2500 * macroOpen + acc * 800 + (isBreak ? 900 : 0);
    this._acid303(t, midiToHz(n + 12), slides[s16] ? midiToHz(nextN + 12) : null, dur * (acc ? 0.96 : 0.72), acc ? 0.25 : 0.15, cut, 14.0, acc === 1);

    if (bar >= 6 && s16 === 10 && bar % 2 === 1) this._metalPing(t, 710 + (phrase % 3) * 90, 0.085);
    if (inB && s16 === 14) this._cowbell(t, 0.095);
  }

  // ---- Track 3: Acid Bunker 303 (140 BPM) ----
  _playAcidBunker(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 185, 42, 0.72, true);
    if (isFill && s16 % 2 === 0) this._kick(t, 215, 52, 0.54, false);
    if (!isBreak && (s16 === 4 || s16 === 12)) this._clap(t, 0.28, 1320);
    if (s16 % 4 === 2) this._hat(t, 0.12, 0.21, 5600);
    else if (bar >= 2) this._hat(t, 0.022, s16 % 2 === 1 ? 0.078 : 0.035, 8400);

    const notesA = [31, 43, 31, 32, 43, 31, 38, 31, 31, 44, 38, 31, 43, 32, 31, 43];
    const notesB = [31, 43, 32, 44, 31, 38, 43, 31, 32, 44, 43, 38, 31, 46, 43, 38];
    const notesC = [31, 46, 43, 38, 31, 44, 43, 32, 31, 43, 38, 46, 44, 43, 38, 32];
    const seq = inB ? (bar % 2 === 0 ? notesB : notesC) : (bar % 4 === 3 ? notesB : notesA);
    const accents = [1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1];
    const slides = [0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1];

    const n = seq[s16];
    const nextN = seq[(s16 + 1) % 16];
    const acc = accents[s16];
    const climb = (bar * 16 + s16) / 256;
    const wobble = 0.5 + 0.5 * Math.sin((bar * 16 + s16) * 0.19 + phrase);
    const cut = 260 + 2700 * (0.35 * wobble + 0.65 * climb) + acc * 900;
    this._acid303(t, midiToHz(n + 12), slides[s16] ? midiToHz(nextN + 12) : null, dur * (acc ? 0.98 : 0.70), acc ? 0.26 : 0.16, cut, 15.5, acc === 1);

    if (s16 === 7 || (bar % 2 === 1 && s16 === 15)) {
      this._metalPing(t, s16 === 7 ? 620 : 840, 0.075);
    }
    if (inB && bar % 2 === 0 && s16 === 0) {
      this._dubChord(t, [55, 56, 62], dur * 2.4, 0.05, 1150);
    }
  }

  // ---- Track 4: Liquid Schranz 303 (145 BPM) ----
  _playLiquidSchranz(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 198, 45, 0.75, true);
    if (isFill) this._kick(t, 212, 56, 0.50, false);
    this._hat(t, s16 % 4 === 2 ? 0.11 : 0.026, s16 % 4 === 2 ? 0.22 : 0.085, s16 % 2 === 0 ? 5200 : 8800);
    if (!isBreak && (s16 === 4 || s16 === 12)) this._clap(t, 0.34, 1700);
    if (inB && (s16 === 7 || s16 === 14)) this._snare(t, 0.22);

    const notesA = [26, 38, 26, 27, 38, 26, 33, 38, 26, 39, 38, 26, 38, 33, 27, 38];
    const notesB = [26, 38, 39, 41, 26, 38, 33, 39, 26, 41, 38, 33, 39, 38, 27, 38];
    const notes = inB ? notesB : notesA;
    const accents = [1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1];
    const slides = [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1];
    const n = notes[s16];
    const nextN = notes[(s16 + 1) % 16];
    const acc = accents[s16];
    const sweep = 420 + 2700 * (0.5 + 0.5 * Math.sin((bar * 16 + s16) * 0.17 + phrase)) + acc * 850;
    this._acid303(t, midiToHz(n + 12), slides[s16] ? midiToHz(nextN + 12) : null, dur * 0.84, acc ? 0.25 : 0.14, sweep, 14.8, s16 % 4 === 3);

    if (bar % 2 === 0 && s16 === 0) {
      const sh = phrase % 2 === 1 ? 5 : 0;
      this._dubChord(t, [62 + sh, 63 + sh], dur * 3.5, 0.055, 1100 + (bar % 8) * 180);
    }
  }

  // ---- Track 5: Tresor Strobe (142 BPM) ----
  _playTresorStrobe(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 190, 46, 0.72, true);
    if (isFill && s16 % 2 === 0) this._snare(t, 0.30);
    this._hat(t, s16 % 4 === 2 ? 0.095 : 0.028, s16 % 4 === 2 ? 0.19 : 0.075, s16 % 2 === 0 ? 5800 : 8600);
    if (!isBreak && (s16 === 4 || s16 === 12)) this._clap(t, 0.28, 1650);

    if (s16 % 4 !== 0) {
      const root = (bar % 4 === 3 ? 34 : 33) + (inB ? 2 : 0);
      this._synth(t, midiToHz(root + (s16 % 4 === 2 ? 12 : 0)), dur * 0.72, 'square', 0.16, 480 + (s16 % 4) * 190, 4.2, false);
    }

    const seqA = [57, 0, 58, 57, 0, 64, 57, 58, 57, 0, 60, 58, 57, 64, 0, 58];
    const seqB = [57, 60, 64, 57, 65, 64, 60, 57, 58, 62, 65, 62, 64, 60, 58, 57];
    const sn = (inB ? seqB : seqA)[s16];
    if (sn) {
      const cut = 950 + 1700 * (0.5 + 0.5 * Math.sin((bar * 16 + s16) * 0.20 + phrase));
      this._synth(t, midiToHz(sn), dur * 0.65, 'sawtooth', 0.135, cut, 5.8, s16 % 4 === 2);
    }
  }

  // ---- Track 6: KitKat Dark EBM (128 BPM) — Sultry Pumping Berlin Body Music ----
  _playKitKatEBM(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 156, 44, 0.72, false);
    if (!isBreak && (s16 === 4 || s16 === 12)) this._snare(t, 0.34);
    if (isFill && (s16 === 12 || s16 === 14 || s16 === 15)) this._snare(t, 0.36);

    // Classic EBM offbeat open hat + syncopated 808 cowbell!
    if (s16 % 4 === 2) this._hat(t, 0.13, 0.18, 6200);
    else if (s16 % 2 === 1 && bar >= 2) this._hat(t, 0.025, 0.055, 9200);
    if (bar >= 4 && (s16 === 3 || s16 === 10 || (inB && s16 === 14))) {
      this._cowbell(t, 0.11);
    }

    // Sleazy octave-jumping dark EBM sawtooth bassline (C minor -> Ab -> Bb -> G)
    const roots = [24, 24, 20, 22];
    const r = roots[Math.floor(bar / 2) % 4] + (phrase % 2 === 1 && inB ? 3 : 0);
    const octPattern = [0, 12, 0, 12, 0, 12, 7, 12, 0, 12, 0, 12, 10, 12, 7, 12];
    const bNote = r + octPattern[s16];
    const cut = 340 + 980 * (0.5 + 0.5 * Math.sin((bar * 16 + s16) * 0.08)) + (s16 % 2 === 1 ? 260 : 0);
    this._synth(t, midiToHz(bNote + 12), dur * 0.78, 'sawtooth', 0.21, cut, 5.2, false);

    // Darkwave velvet synth lead arpeggio in Section B & Phrase 2+
    if ((inB || bar >= 4) && (s16 % 2 === 0)) {
      const arp = [60, 63, 67, 70, 72, 70, 67, 63];
      const aNote = arp[(s16 / 2 + bar) % arp.length] + (r - 24);
      this._synth(t, midiToHz(aNote), dur * 0.9, 'square', 0.075, 1100 + (inB ? 750 : 0), 3.2, true);
    }
    if (bar % 4 === 0 && s16 === 0) {
      this._dubChord(t, [r + 24, r + 27, r + 31, r + 34], dur * 4.5, 0.055, 920);
    }
  }

  // ---- Track 7: Panorama Dub (131 BPM) — Hypnotic Deep Berlin Dub-Techno ----
  _playPanoramaDub(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 148, 39, 0.68, true);
    if (isFill && s16 % 2 === 0) this._tom(t, 190 - (s16 - 12) * 18, 85, 0.24);
    if (s16 % 4 === 2) this._hat(t, 0.14, 0.17, 7400);
    else if (s16 % 2 === 1) this._hat(t, 0.028, bar >= 4 ? 0.072 : 0.035, 9800);
    if (!isBreak && bar >= 4 && (s16 === 4 || s16 === 12)) this._clap(t, 0.20, 1100);

    // Warm rolling sub-bass pulse
    const subSeq = [29, 0, 0, 29, 0, 0, 32, 0, 29, 0, 34, 0, 0, 32, 0, 29];
    const sb = subSeq[s16];
    if (sb) {
      this._synth(t, midiToHz(sb + 12), dur * 1.15, 'triangle', 0.26, 360, 1.5, false);
    }

    // Signature lush echoing minor-9th dub-techno chord stabs!
    const isStab = s16 === 3 || (bar % 2 === 1 && s16 === 10) || (inB && s16 === 14);
    if (isStab) {
      const root = (bar % 8 >= 4 ? 56 : 53) + (phrase % 2 === 1 ? 2 : 0);
      const chord = [root, root + 3, root + 7, root + 10, root + 14];
      const cut = 620 + 1350 * (0.5 + 0.5 * Math.sin((bar * 16 + s16) * 0.07)) + (inB ? 420 : 0);
      this._dubChord(t, chord, dur * 1.35, 0.062, cut);
    }

    // Subtle hypnotic high dub ping
    if (inB && (s16 === 6 || s16 === 15)) {
      this._metalPing(t, 920 + (bar % 3) * 140, 0.055);
    }
  }

  // ---- Track 8: Rave Hardgroove (148 BPM) — Tribal Funky High-Energy Warehouse ----
  _playRaveHardgroove(s16, bar, phrase, inB, isBreak, isFill, t, dur) {
    if (!isBreak && !isFill && s16 % 4 === 0) this._kick(t, 195, 46, 0.74, true);
    if (isFill) this._kick(t, 210, 54, 0.52, false);
    if (!isBreak && (s16 === 4 || s16 === 12)) this._clap(t, 0.30, 1550);
    if (s16 % 4 === 2) this._hat(t, 0.11, 0.22, 6600);
    else this._hat(t, 0.022, s16 % 2 === 1 ? 0.095 : 0.04, 9200);

    // Funky syncopated tribal Hardgroove tom/conga groove!
    const tomPattern = [0, 0, 165, 0, 0, 128, 0, 195, 0, 0, 145, 0, 0, 180, 130, 0];
    const tomHz = tomPattern[s16];
    if (tomHz && !isFill) {
      this._tom(t, tomHz * (inB ? 1.12 : 1.0), tomHz * 0.54, 0.26);
    }
    if (bar >= 4 && (s16 === 7 || s16 === 15)) this._cowbell(t, 0.09);

    // Bouncing rolling funk-techno bass + counter-acid in Section B!
    const bNotes = [33, 0, 33, 36, 0, 33, 38, 0, 33, 36, 0, 40, 38, 0, 36, 33];
    const bn = bNotes[s16];
    if (bn) {
      const nextBn = bNotes[(s16 + 1) % 16] || bn;
      if (inB) {
        const cut = 520 + 2100 * (0.5 + 0.5 * Math.sin((bar * 16 + s16) * 0.22));
        this._acid303(t, midiToHz(bn + 12), midiToHz(nextBn + 12), dur * 0.80, 0.21, cut, 12.5, s16 % 4 === 3);
      } else {
        this._synth(t, midiToHz(bn + 12), dur * 0.78, 'sawtooth', 0.22, 680 + (s16 % 4) * 140, 4.5, false);
      }
    }

    // Euphoric 90s warehouse rave chord stabs!
    if ((s16 === 0 && bar % 2 === 0) || (inB && (s16 === 6 || s16 === 11))) {
      const sh = phrase % 2 === 1 ? 3 : 0;
      this._dubChord(t, [57 + sh, 60 + sh, 64 + sh, 67 + sh], dur * 1.4, 0.058, 1650);
    }
  }

  // ---- Synthesized Voices (303 Acid, Kick, Snare, Clap, Hat, Cowbell, Tribal Tom, Dub Chord, Riser) ----
  _acid303(t, startFreq, slideFreq, dur, gainVal, peakCutoff, resQ, sendEcho = false) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startFreq, t);
    if (slideFreq && slideFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideFreq, t + dur * 0.62);
    }

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.Q.setValueAtTime(resQ, t);
    filt.frequency.setValueAtTime(Math.max(180, peakCutoff * 0.35), t);
    filt.frequency.exponentialRampToValueAtTime(Math.min(6200, peakCutoff), t + 0.014);
    filt.frequency.exponentialRampToValueAtTime(Math.max(160, peakCutoff * 0.18), t + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filt).connect(g);
    g.connect(this.acidDrive);
    if (sendEcho && this.echoSend) g.connect(this.echoSend);

    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _kick(t, startHz, endHz, gainVal, sendRumble = false) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(endHz, t + 0.075);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
    osc.connect(g);
    g.connect(this.driveNode);
    if (sendRumble && this.rumbleSend) g.connect(this.rumbleSend);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  _snare(t, gainVal) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    const og = ctx.createGain();
    og.gain.setValueAtTime(gainVal * 0.65, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(og).connect(this.driveNode);
    osc.start(t);
    osc.stop(t + 0.12);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1250, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(gainVal * 0.8, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    src.connect(hp).connect(ng);
    ng.connect(this.driveNode);
    if (this.echoSend) ng.connect(this.echoSend);
    src.start(t);
    src.stop(t + 0.17);
  }

  _clap(t, gainVal, freq = 1350) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq, t);
    bp.Q.setValueAtTime(1.2, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    src.connect(bp).connect(g);
    g.connect(this.driveNode);
    if (this.echoSend) g.connect(this.echoSend);
    src.start(t);
    src.stop(t + 0.15);
  }

  _hat(t, decay, gainVal, hpFreq = 7200) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(hpFreq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(hp).connect(g).connect(this.driveNode);
    src.start(t);
    src.stop(t + decay + 0.02);
  }

  _cowbell(t, gainVal) {
    const ctx = this.ctx;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, t);
    bp.Q.setValueAtTime(2.6, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    bp.connect(g).connect(this.driveNode);
    for (const freq of [560, 845]) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      osc.connect(bp);
      osc.start(t);
      osc.stop(t + 0.16);
    }
  }

  _tom(t, startHz, endHz, gainVal) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g).connect(this.driveNode);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  _metalPing(t, freq, gainVal) {
    const ctx = this.ctx;
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();
    car.type = 'triangle';
    mod.type = 'square';
    car.frequency.setValueAtTime(freq, t);
    mod.frequency.setValueAtTime(freq * 2.71, t);
    modG.gain.setValueAtTime(freq * 1.4, t);
    modG.gain.exponentialRampToValueAtTime(10, t + 0.11);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    mod.connect(modG).connect(car.frequency);
    car.connect(g);
    g.connect(this.driveNode);
    if (this.echoSend) g.connect(this.echoSend);
    mod.start(t);
    car.start(t);
    mod.stop(t + 0.18);
    car.stop(t + 0.18);
  }

  _dubChord(t, midiNotes, dur, gainVal, cutoff) {
    for (const m of midiNotes) {
      this._synth(t, midiToHz(m), dur, 'sawtooth', gainVal, cutoff, 3.4, true);
    }
  }

  _riser(t, dur, gainVal) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(3.2, t);
    bp.frequency.setValueAtTime(320, t);
    bp.frequency.exponentialRampToValueAtTime(4200, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(gainVal, t + dur * 0.92);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(this.driveNode);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  _synth(t, freq, dur, type, gainVal, cutoff, q, sendEcho = false) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(cutoff, t);
    filt.frequency.exponentialRampToValueAtTime(Math.max(140, cutoff * 0.28), t + dur);
    filt.Q.setValueAtTime(q, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filt).connect(g);
    g.connect(this.driveNode);
    if (sendEcho && this.echoSend) g.connect(this.echoSend);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}
