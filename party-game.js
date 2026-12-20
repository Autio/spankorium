/**
 * Spanko's Birthday Bash — Party Arcade Engine (v2)
 *
 * Features:
 *  - 6 anatomical buttock target zones snapped to any woman or man sculpt
 *  - Color-coded Momentum Tiers with clear guest-friendly labels:
 *      GENTLE  (Cyan)        — Soft delicate tap
 *      FIRM    (Amber)       — Solid confident smack
 *      SPANKO! (Hot Magenta) — High-momentum sweeping flick-swipe!
 *  - Rare Red Circle + Cross (✕ DON'T HIT!) hazard targets with penalties
 *  - Classic nostalgic 3-letter arcade initials entry AFTER each round
 *  - Fair 50/50 Guy-or-Gyal full-body randomizer per round
 *  - Persistent Party Leaderboard & Official Chronological Spank Log
 */

const STORAGE_BOARD_KEY = 'spanko_party_live_leaderboard_v3';
const STORAGE_LOG_KEY = 'spanko_party_live_log_v3';
const STORAGE_STATS_KEY = 'spanko_party_live_stats_v3';

export const MOMENTUM_TIERS = {
  gentle: {
    id: 'gentle',
    label: 'GENTLE',
    cue: 'Soft Tap',
    colorHex: 0x48dbfb,
    cssColor: '#48dbfb',
    minMom: 0.0,
    maxMom: 0.46,
    idealMom: 0.22,
    hitCallouts: ['SILKY GENTLE!', 'VELVET TOUCH!', 'TENDER PANACHE!', 'FEATHERLIGHT!'],
    wrongCallout: 'TOO HARD! BE GENTLE!',
  },
  firm: {
    id: 'firm',
    label: 'FIRM',
    cue: 'Crisp Smack',
    colorHex: 0xffa94d,
    cssColor: '#ffa94d',
    minMom: 0.32,
    maxMom: 0.78,
    idealMom: 0.54,
    hitCallouts: ['SOLID FIRM!', 'CRISP SMACK!', 'PURE STYLE!', 'TEXTBOOK FORM!'],
    wrongLowCallout: 'A BIT FIRMER!',
    wrongHighCallout: 'WHOA! FIRM, NOT SPANKO!',
  },
  spanko: {
    id: 'spanko',
    label: 'SPANKO!',
    cue: 'Fast Swipe!',
    colorHex: 0xff47a3,
    cssColor: '#ff47a3',
    minMom: 0.62,
    maxMom: 1.0,
    idealMom: 0.88,
    hitCallouts: ['⚡ FULL SPANKO!!', '✨ SPANKO APPROVED!', '🔥 ROYAL WALLOP!', '⚡ DIVINE FLICK!', '🔥 SILKY THUNDER!'],
    wrongCallout: 'SWIPE FASTER FOR SPANKO!',
  },
};

export const OVERSPANK_CALLOUTS = {
  gentleOverkill: [
    '🚨 CHILL!! IT SAID GENTLE!!',
    '🥐 YOU PULVERIZED THE DOUGH!!',
    '🚓 EASY THERE, HERCULES!!',
    '🔨 THIS IS A BAKERY, NOT WWE!!',
    '👵 THAT WAS NOT A GENTLE PAT!!',
  ],
  firmNuclear: [
    '🥵 EASY TIGER! FIRM, NOT NUCLEAR!',
    '🚀 TOO MUCH JUICE!!',
    '👮 SPANK POLICE! DIAL IT BACK!',
  ],
  unsolicited: [
    '🚫 UNSOLICITED SPANK!!',
    '🫣 WRONG CHEEK, BOSS!!',
    '✋ NOBODY ASKED FOR THAT ONE!!',
    '🧭 CHECK YOUR AIM!!',
    '👮 TOO EAGER! WATCH THE GLOW!',
  ],
  idleRoasts: [
    '🥐 THE DOUGH IS BEGGING FOR MERCY!',
    '🚨 SPANKO HR HAS BEEN NOTIFIED!',
    '👀 STILL GOING?! HIT START ROUND!',
    '🔥 SAVE SOME VIGOR FOR THE LEADERBOARD!',
  ],
  lowBlowMale: [
    '🔔 DING-DING-DING!! NOT THE CROWN JEWELS!!',
    '🚨 LOW BLOW FOUL!! REF!!',
    '⚡ CRITICAL HIT TO THE FAMILY TREE!!',
    '🎪 WRONG SIDE!! FALSETTO ACTIVATED!!',
  ],
  lowBlowFemale: [
    '🔔 DING-DING-DING!! WRONG ZIP CODE!!',
    '🚨 LOW BLOW FOUL!! WRONG SIDE!!',
    '🎪 REF!! BLOW THE WHISTLE!!',
    '⚡ HEY!! THE CHEEKS ARE IN THE BACK!!',
  ],
};

export const HAZARD_CONFIG = {
  label: "DON'T HIT!",
  colorHex: 0xff2638,
  cssColor: '#ff3b4e',
  penaltyPoints: 450,
};

/**
 * Pick a fair 50/50 Guy-or-Gyal randomized challenger (model, shape, volume, underwear, color).
 */
export function pickRandomChallenger(bodyModels, bottomShapes, underwearColors) {
  const allModels = Object.values(bodyModels);
  const women = allModels.filter((m) => m.gender === 'female');
  const men = allModels.filter((m) => m.gender === 'male');

  // True 50/50 coin flip so every round is a genuine surprise: guy or gyal!
  const pickMale = Math.random() < 0.5;
  const pool = pickMale && men.length ? men : women;
  const model = pool[Math.floor(Math.random() * pool.length)];

  const shapeList = Object.values(bottomShapes);
  const shape = shapeList[Math.floor(Math.random() * shapeList.length)];

  // Snapped volume scale steps (0.90, 0.96, 1.02, 1.08, 1.14, 1.20) for fast cache reuse
  const scales = [0.90, 0.96, 1.02, 1.08, 1.14, 1.20];
  const bottomScale = scales[Math.floor(Math.random() * scales.length)];

  const womenUnderwear = ['cheeky', 'bikini', 'boyshort', 'shorts', 'thong'];
  const menUnderwear = ['boxer', 'shorts', 'boyshort'];
  const uPool = model.gender === 'male' ? menUnderwear : womenUnderwear;
  const underwearId = uPool[Math.floor(Math.random() * uPool.length)];

  const colorObj = underwearColors[Math.floor(Math.random() * underwearColors.length)];
  const showTop = model.gender === 'female' ? true : Math.random() < 0.45;

  return {
    modelId: model.id,
    bottomShapeId: shape.id,
    bottomScale,
    underwearId,
    underwearColor: colorObj.id,
    showTop,
    genderLabel: model.gender === 'male' ? 'GUY' : 'GYAL',
    modelName: model.label,
    shapeLabel: shape.label,
  };
}

export function computeTargetZones(meshData) {
  const hs = meshData.heightScale || 1.0;
  const cL = meshData.lobeCenters.left;
  const cR = meshData.lobeCenters.right;
  const zSurf = Math.max(cL[2], cR[2]) + 0.055;
  const xOff = Math.abs(cR[0]) + 0.008;

  const restPos = meshData.restPositions;
  const restNrm = meshData.restNormals;
  const vCount = restPos.length / 3;

  function snapToPosteriorSurface(tx, ty, tz) {
    let bestIdx = 0;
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
    return { x: restPos[bestIdx], y: restPos[bestIdx + 1], z: restPos[bestIdx + 2] };
  }

  return [
    {
      id: 'L_UPPER',
      side: 'L',
      label: 'Left Upper',
      short: 'L · UPPER',
      radius: 0.056,
      center: snapToPosteriorSurface(-xOff * 1.05, -0.024 * hs, zSurf),
    },
    {
      id: 'L_CROWN',
      side: 'L',
      label: 'Left Crown',
      short: 'L · CROWN',
      radius: 0.060,
      center: snapToPosteriorSurface(-xOff * 0.96, -0.072 * hs, zSurf + 0.025),
    },
    {
      id: 'L_LOWER',
      side: 'L',
      label: 'Left Lower',
      short: 'L · LOWER',
      radius: 0.056,
      center: snapToPosteriorSurface(-xOff * 0.94, -0.120 * hs, zSurf),
    },
    {
      id: 'R_UPPER',
      side: 'R',
      label: 'Right Upper',
      short: 'R · UPPER',
      radius: 0.056,
      center: snapToPosteriorSurface(xOff * 1.05, -0.024 * hs, zSurf),
    },
    {
      id: 'R_CROWN',
      side: 'R',
      label: 'Right Crown',
      short: 'R · CROWN',
      radius: 0.060,
      center: snapToPosteriorSurface(xOff * 0.96, -0.072 * hs, zSurf + 0.025),
    },
    {
      id: 'R_LOWER',
      side: 'R',
      label: 'Right Lower',
      short: 'R · LOWER',
      radius: 0.056,
      center: snapToPosteriorSurface(xOff * 0.94, -0.120 * hs, zSurf),
    },
  ];
}

export function getPartyRank(score) {
  if (score >= 9500) return { grade: 'S+', title: 'SPANKO LEGEND', color: '#ffd43b' };
  if (score >= 6800) return { grade: 'S', title: 'GRAND VIRTUOSO', color: '#ff47a3' };
  if (score >= 4500) return { grade: 'A', title: 'PARTY SHOWSTOPPER', color: '#69db7c' };
  if (score >= 2400) return { grade: 'B', title: 'VIGOROUS GUEST', color: '#48dbfb' };
  return { grade: 'C', title: 'POLITE TAPPER', color: '#ced4da' };
}

export class SpankelPartyGame {
  constructor() {
    this.active = false;
    this.roundDuration = 30.0;
    this.timeLeft = 30.0;
    this.lastInitials = 'SPK';

    this.zones = [];
    this.currentZone = null;
    this.currentTier = MOMENTUM_TIERS.firm;
    this.zoneTimer = 0;

    // Rare Red Circle + Cross hazard zone (DO NOT HIT!)
    this.hazardZone = null;
    this.hazardTimer = 0;
    this.hazardCooldown = 2; // never spawn a hazard on the very first 2 targets (guest-friendly!)

    this.pulseClock = 0;
    this.lastCountdownSec = 4;

    // Live round stats
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.hits = 0;
    this.perfectMatches = 0;
    this.penalties = 0;
    this.overspanks = 0;
    this.panacheCount = 0;
    this.lastHitTime = 0;
    this.lastSide = null;
    this.fever = 0;
    this.feverTimer = 0;
    this.peakDispMm = 0;
    this.lastMomentum = 0;
    this.spankoStreak = 0;
    this.lastSpankoTime = 0;
    this.idleMashTimes = [];
    this.lastIdleRoastTime = -10;
    this.lastFeedbackText = 'Match the color momentum: Cyan=GENTLE · Amber=FIRM · Pink=SPANKO!';
    this.lastFeedbackColor = '#eef1f7';

    this.pillars = { vigor: 0, energy: 0, style: 0, panache: 0 };
    this.pendingSummary = null;

    this.leaderboard = this._loadLeaderboard();
    this.log = this._loadLog();
    this.partyStats = this._loadStats();
    this.onEvent = null;
  }

  _loadStats() {
    try {
      const raw = localStorage.getItem(STORAGE_STATS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          return {
            totalSpanks: Number(p.totalSpanks || 0),
            guysSpanked: Number(p.guysSpanked || 0),
            gyalsSpanked: Number(p.gyalsSpanked || 0),
            totalRounds: Number(p.totalRounds || 0),
            peakDispMm: Number(p.peakDispMm || 0),
            peakDispHolder: p.peakDispHolder || '---',
          };
        }
      }
    } catch {}
    return {
      totalSpanks: 0,
      guysSpanked: 0,
      gyalsSpanked: 0,
      totalRounds: 0,
      peakDispMm: 0,
      peakDispHolder: '---',
    };
  }

  _saveStats() {
    try {
      localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(this.partyStats));
    } catch {}
  }

  setRoundDuration(sec) {
    this.roundDuration = Math.max(15, Math.min(90, Number(sec) || 30));
    if (!this.active) this.timeLeft = this.roundDuration;
  }

  _loadLeaderboard() {
    try {
      const raw = localStorage.getItem(STORAGE_BOARD_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((r) =>
            r && r.title === 'SPANKEL LEGEND' ? { ...r, title: 'SPANKO LEGEND' } : r
          );
        }
      }
    } catch {}
    return [];
  }

  _saveLeaderboard() {
    try {
      localStorage.setItem(STORAGE_BOARD_KEY, JSON.stringify(this.leaderboard.slice(0, 40)));
    } catch {}
  }

  _loadLog() {
    try {
      const raw = localStorage.getItem(STORAGE_LOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }

  _saveLog() {
    try {
      localStorage.setItem(STORAGE_LOG_KEY, JSON.stringify(this.log.slice(0, 300)));
    } catch {}
  }

  setZonesFromMesh(meshData) {
    this.zones = computeTargetZones(meshData);
    if (this.active && this.zones.length) {
      const prevId = this.currentZone?.id;
      this.currentZone = this.zones.find((z) => z.id === prevId) || this.zones[0];
      if (this.hazardZone) {
        this.hazardZone = this.zones.find((z) => z.id === this.hazardZone.id) || null;
      }
    }
  }

  startRound(modelMeta) {
    this.active = true;
    this.timeLeft = this.roundDuration;
    this.lastCountdownSec = 4;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.hits = 0;
    this.perfectMatches = 0;
    this.penalties = 0;
    this.overspanks = 0;
    this.panacheCount = 0;
    this.lastHitTime = 0;
    this.lastSide = null;
    this.fever = 0;
    this.feverTimer = 0;
    this.peakDispMm = 0;
    this.lastMomentum = 0;
    this.spankoStreak = 0;
    this.lastSpankoTime = 0;
    this.idleMashTimes = [];
    this.lastIdleRoastTime = -10;
    this.hazardZone = null;
    this.hazardTimer = 0;
    this.hazardCooldown = 2;
    this.pendingSummary = null;
    this.pillars = { vigor: 0, energy: 0, style: 0, panache: 0 };
    this.roundModelMeta = modelMeta;
    this.lastFeedbackText = `🎲 Challenger: ${modelMeta.label} (${modelMeta.shape}) — Match color momentum!`;
    this.lastFeedbackColor = '#ffd43b';

    this._pickNextTarget(true, true);
    this._appendLog({
      type: 'round_start',
      model: modelMeta.label,
      text: `🎲 Random Round Started · ${modelMeta.label} (${modelMeta.shape})`,
    });
    this.onEvent?.('round_start', this.getSnapshot());
  }

  stopRound(openInitialsEntry = false) {
    if (!this.active) return null;
    this.active = false;
    this.currentZone = null;
    this.hazardZone = null;

    const rank = getPartyRank(this.score);
    const summary = {
      id: `run-${Date.now()}`,
      initials: this.lastInitials,
      score: Math.round(this.score),
      grade: rank.grade,
      title: rank.title,
      color: rank.color,
      modelLabel: this.roundModelMeta?.label || 'Studio',
      hits: this.hits,
      perfectMatches: this.perfectMatches,
      bestCombo: this.bestCombo,
      panacheCount: this.panacheCount,
      penalties: this.penalties,
      overspanks: this.overspanks,
      peakDispMm: Math.round(this.peakDispMm),
      timestamp: new Date().toISOString(),
    };

    if (openInitialsEntry) {
      this.pendingSummary = summary;
    }

    this.onEvent?.('round_end', { summary, openInitialsEntry });
    return summary;
  }

  /**
   * Classic arcade post-round 3-letter initials commit!
   */
  commitPendingScore(initials3) {
    const clean = String(initials3 || 'SPK')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padEnd(3, 'A')
      .slice(0, 3);
    this.lastInitials = clean;

    if (!this.pendingSummary) return null;
    const entry = { ...this.pendingSummary, initials: clean };
    this.pendingSummary = null;

    this.leaderboard.push(entry);
    this.leaderboard.sort((a, b) => b.score - a.score);
    this.leaderboard = this.leaderboard.slice(0, 30);
    this._saveLeaderboard();

    this.partyStats.totalRounds = (this.partyStats.totalRounds || 0) + 1;
    if ((entry.peakDispMm || 0) >= (this.partyStats.peakDispMm || 0) && (entry.peakDispMm || 0) > 0) {
      this.partyStats.peakDispMm = entry.peakDispMm;
      this.partyStats.peakDispHolder = clean;
    }
    this._saveStats();

    this._appendLog({
      type: 'round_end',
      initials: clean,
      model: entry.modelLabel,
      score: entry.score,
      text: `🏆 [${clean}] scored ${entry.score.toLocaleString()} pts (${entry.grade} ${entry.title}) on ${entry.modelLabel} · ${entry.hits} hits · ×${entry.bestCombo} combo · ✨${entry.panacheCount} panache · ✕${entry.penalties} penalties`,
    });

    this.onEvent?.('board_updated', { leaderboard: this.leaderboard, newEntryId: entry.id });
    return entry;
  }

  _pickNextTarget(preferOpposite = true, firstOfRound = false) {
    if (!this.zones.length) return;
    const prevId = this.currentZone?.id;
    const prevSide = this.currentZone?.side;
    let pool = this.zones.filter((z) => z.id !== prevId);
    if (preferOpposite && prevSide && Math.random() < 0.72) {
      const opp = pool.filter((z) => z.side !== prevSide);
      if (opp.length) pool = opp;
    }
    this.currentZone = pool[Math.floor(Math.random() * pool.length)];
    this.zoneTimer = 0;

    // Pick momentum tier (first target is always FIRM so guests immediately calibrate!)
    if (firstOfRound) {
      this.currentTier = MOMENTUM_TIERS.firm;
    } else {
      const r = Math.random();
      if (r < 0.30) this.currentTier = MOMENTUM_TIERS.gentle;
      else if (r < 0.64) this.currentTier = MOMENTUM_TIERS.firm;
      else this.currentTier = MOMENTUM_TIERS.spanko;
    }

    // Rare Red Circle + Cross hazard (spawns ~24% of the time on the OPPOSITE cheek!)
    if (this.hazardCooldown > 0) {
      this.hazardCooldown--;
      this.hazardZone = null;
    } else if (!this.hazardZone && Math.random() < 0.24) {
      const oppZones = this.zones.filter((z) => z.side !== this.currentZone.side);
      if (oppZones.length) {
        this.hazardZone = oppZones[Math.floor(Math.random() * oppZones.length)];
        this.hazardTimer = 3.6;
        this.hazardCooldown = 3; // keep red cross hazards genuinely rare & exciting!
      }
    } else if (this.hazardZone && this.hazardZone.id === this.currentZone.id) {
      this.hazardZone = null;
    }
  }

  /**
   * Evaluate a strike using normalized gesture momentum [0..1]:
   *   0.00..0.38 = GENTLE
   *   0.38..0.70 = FIRM
   *   0.70..1.00 = SPANKO!
   */
  registerSpank({ localPoint, momentum = 0.5, swipeSpeedPx = 0, physicsTelemetry, modelMeta, cameraAngleBonus = 1.0, heightScale = 1.0 }) {
    const now = performance.now() / 1000;
    const mom = Math.max(0, Math.min(1, momentum));
    this.lastMomentum = mom;

    const dispMm = Math.max(physicsTelemetry?.peakDisplacementMm || 0, (0.5 + mom * 1.6) * 16);
    if (dispMm > this.peakDispMm) this.peakDispMm = dispMm;

    // Track tonight's cumulative Spankorium party stats!
    this.partyStats.totalSpanks = (this.partyStats.totalSpanks || 0) + 1;
    if (modelMeta?.gender === 'male') this.partyStats.guysSpanked = (this.partyStats.guysSpanked || 0) + 1;
    else this.partyStats.gyalsSpanked = (this.partyStats.gyalsSpanked || 0) + 1;
    if (dispMm > (this.partyStats.peakDispMm || 0)) {
      this.partyStats.peakDispMm = Math.round(dispMm);
    }
    if (this.partyStats.totalSpanks % 3 === 0) this._saveStats();

    const sideStr = localPoint.x < 0 ? 'Left Cheek' : 'Right Cheek';
    const momLabel = mom >= 0.66 ? 'SPANKO!' : mom >= 0.34 ? 'FIRM' : 'GENTLE';

    // 0. CHECK FRONT PELVIC / GENITAL ZONE ("LOW BLOW" — triggers crazayy cartoon chaos sounds!)
    const yNorm = localPoint.y / (heightScale || 1.0);
    const isLowBlow =
      Math.abs(localPoint.x) < 0.068 &&
      yNorm >= -0.20 &&
      yNorm <= -0.04 &&
      localPoint.z < 0.032;

    if (isLowBlow) {
      const pool = modelMeta?.gender === 'male' ? OVERSPANK_CALLOUTS.lowBlowMale : OVERSPANK_CALLOUTS.lowBlowFemale;
      const callout = pool[Math.floor(Math.random() * pool.length)];

      if (this.active) {
        const pen = 250;
        this.score = Math.max(0, this.score - pen);
        this.combo = 0;
        this.spankoStreak = 0;
        this.fever = Math.max(0, this.fever - 25);
        this.penalties++;
        this.overspanks++;
        this.lastFeedbackText = `${callout} (-${pen} pts FOUL!)`;
        this.lastFeedbackColor = '#ff3b4e';

        this._appendLog({
          type: 'penalty',
          model: modelMeta.label,
          zone: 'LOW BLOW (FRONT)',
          points: -pen,
          text: `🔔 LOW BLOW FOUL (-${pen} pts) · ${callout} on ${modelMeta.label}`,
        });
        this.onEvent?.('low_blow', { points: -pen, callout, gender: modelMeta?.gender });
        return {
          inGame: true,
          hit: false,
          isLowBlow: true,
          isPenalty: true,
          points: -pen,
          callout,
          color: '#ffd43b',
          popupScale: 1.48,
        };
      } else {
        this._appendLog({
          type: 'overspank',
          model: modelMeta.label,
          zone: 'LOW BLOW (FRONT)',
          text: `🔔 LOW BLOW! ${callout} on ${modelMeta.label}`,
        });
        this.onEvent?.('low_blow', { points: 0, callout, gender: modelMeta?.gender });
        return {
          inGame: false,
          isLowBlow: true,
          callout,
          color: '#ffd43b',
          popupScale: 1.48,
        };
      }
    }

    // Sandbox logging + escalating sequential SPANKO! label growth + funny idle overspank roasts!
    if (!this.active) {
      // Track rapid unsolicited slapping when no round is even running
      this.idleMashTimes.push(now);
      this.idleMashTimes = this.idleMashTimes.filter((t) => now - t < 2.8);
      const isIdleOverspank = this.idleMashTimes.length >= 7 && now - this.lastIdleRoastTime > 3.2;

      const isSpanko = mom >= 0.66;
      if (isSpanko) {
        this.spankoStreak = now - this.lastSpankoTime < 2.6 ? this.spankoStreak + 1 : 1;
        this.lastSpankoTime = now;
      } else {
        this.spankoStreak = 0;
      }
      const spankoScale = isSpanko ? Math.min(1.92, 1.04 + (this.spankoStreak - 1) * 0.22) : 1.0;
      const isPanache = isSpanko || swipeSpeedPx > 520;
      this._appendLog({
        type: isIdleOverspank ? 'overspank' : 'sandbox_hit',
        model: modelMeta.label,
        zone: sideStr,
        panache: isPanache,
        text: isIdleOverspank
          ? `🚨 Idle Overspank! ${modelMeta.label} (${sideStr}) — 7+ rapid slaps with no round running!`
          : `Sandbox · ${modelMeta.label} (${sideStr}) · ${momLabel}${this.spankoStreak > 1 ? ` ×${this.spankoStreak}` : ''} (${Math.round(mom * 100)}%) · ${dispMm.toFixed(1)}mm`,
      });
      let sandCallout = null;
      let sandColor = isSpanko ? (this.spankoStreak >= 4 ? '#ffd43b' : '#ff47a3') : mom >= 0.34 ? '#ffa94d' : '#48dbfb';
      if (isIdleOverspank) {
        this.lastIdleRoastTime = now;
        this.idleMashTimes = [];
        sandCallout = OVERSPANK_CALLOUTS.idleRoasts[Math.floor(Math.random() * OVERSPANK_CALLOUTS.idleRoasts.length)];
        sandColor = '#ff9f43';
      } else if (isSpanko) {
        if (this.spankoStreak >= 5) sandCallout = `👑 GODLIKE SPANKO ×${this.spankoStreak}!!`;
        else if (this.spankoStreak === 4) sandCallout = `💥 ULTRA SPANKO ×4!!`;
        else if (this.spankoStreak === 3) sandCallout = `🔥 MEGA SPANKO ×3!!`;
        else if (this.spankoStreak === 2) sandCallout = `⚡ SPANKO ×2!!`;
        else sandCallout = `⚡ SPANKO!!`;
      }
      return {
        inGame: false,
        isOverspank: isIdleOverspank,
        callout: sandCallout,
        color: sandColor,
        popupScale: isIdleOverspank ? 1.28 : spankoScale,
        spankoStreak: this.spankoStreak,
      };
    }

    // 1. CHECK RARE RED CROSS HAZARD FIRST! (Do NOT hit!)
    if (this.hazardZone) {
      const hDist = Math.hypot(
        localPoint.x - this.hazardZone.center.x,
        localPoint.y - this.hazardZone.center.y,
        localPoint.z - this.hazardZone.center.z
      );
      if (hDist <= this.hazardZone.radius * 1.38) {
        const pen = HAZARD_CONFIG.penaltyPoints;
        this.score = Math.max(0, this.score - pen);
        this.combo = 0;
        this.spankoStreak = 0;
        this.fever = Math.max(0, this.fever - 35);
        this.feverTimer = 0;
        this.penalties++;
        this.pillars.style = Math.max(0, this.pillars.style - 28);
        const hLabel = this.hazardZone.label;
        this.hazardZone = null;

        this.lastFeedbackText = `✕ PENALTY -${pen}! You hit the Red Cross on ${hLabel}!`;
        this.lastFeedbackColor = HAZARD_CONFIG.cssColor;

        this._appendLog({
          type: 'penalty',
          model: modelMeta.label,
          zone: hLabel,
          points: -pen,
          text: `✕ PENALTY (-${pen} pts) · Hit RED CROSS on ${hLabel} (${modelMeta.label})`,
        });

        this.onEvent?.('penalty', { points: -pen, zone: hLabel });
        return {
          inGame: true,
          hit: false,
          isPenalty: true,
          points: -pen,
          callout: `✕ PENALTY! DON'T HIT RED!`,
          color: HAZARD_CONFIG.cssColor,
        };
      }
    }

    // 2. CHECK ACTIVE VALID TARGET ZONE
    const target = this.currentZone;
    const tier = this.currentTier;
    if (!target || !tier) return { inGame: true, hit: false };

    const dist = Math.hypot(
      localPoint.x - target.center.x,
      localPoint.y - target.center.y,
      localPoint.z - target.center.z
    );
    const hitRadius = target.radius * 1.52;
    const isBullseye = dist <= target.radius * 0.80;

    if (dist > hitRadius) {
      // Unsolicited off-target overspank! Penalize funnily if slapping hard or wildly off-target!
      const isHardOffTarget = mom >= 0.42;
      const pen = isHardOffTarget ? 120 : 60;
      this.score = Math.max(0, this.score - pen);
      this.combo = 0;
      this.spankoStreak = 0;
      this.overspanks++;
      this.penalties++;
      this.pillars.style = Math.max(0, this.pillars.style - 18);

      const roast = OVERSPANK_CALLOUTS.unsolicited[Math.floor(Math.random() * OVERSPANK_CALLOUTS.unsolicited.length)];
      this.lastFeedbackText = `${roast} (-${pen} pts · Target is ${tier.label} on ${target.label})`;
      this.lastFeedbackColor = '#ff922b';

      this._appendLog({
        type: 'overspank',
        model: modelMeta.label,
        zone: sideStr,
        points: -pen,
        text: `🚨 OVERSPANK (-${pen} pts) · Unsolicited spank on ${sideStr} (wanted ${target.label})`,
      });

      this.onEvent?.('overspank', { points: -pen, roast });
      return {
        inGame: true,
        hit: false,
        isOverspank: true,
        callout: roast,
        points: -pen,
        color: '#ff922b',
        popupScale: 1.18,
      };
    }

    // 3. OVERSPANK OVERKILL PENALTIES (Slamming way too hard when GENTLE or FIRM was requested!)
    if (tier.id === 'gentle' && mom >= 0.62) {
      const pen = 180;
      this.score = Math.max(0, this.score - pen);
      this.combo = 0;
      this.spankoStreak = 0;
      this.fever = Math.max(0, this.fever - 18);
      this.overspanks++;
      this.penalties++;
      this.pillars.style = Math.max(0, this.pillars.style - 22);

      const roast = OVERSPANK_CALLOUTS.gentleOverkill[Math.floor(Math.random() * OVERSPANK_CALLOUTS.gentleOverkill.length)];
      this.lastFeedbackText = `${roast} (-${pen} pts · ${Math.round(mom * 100)}% power on a GENTLE zone!)`;
      this.lastFeedbackColor = '#ff7b54';

      this._appendLog({
        type: 'overspank',
        model: modelMeta.label,
        zone: `${target.label} [GENTLE]`,
        points: -pen,
        text: `🚨 OVERSPANK (-${pen} pts) · Walloped a GENTLE zone (${Math.round(mom * 100)}% power!) on ${target.label}`,
      });

      this._pickNextTarget(true, false);
      this.onEvent?.('overspank', { points: -pen, roast });
      return {
        inGame: true,
        hit: false,
        isOverspank: true,
        callout: roast,
        points: -pen,
        color: '#ff7b54',
        popupScale: 1.26,
      };
    }

    if (tier.id === 'firm' && mom >= 0.90) {
      const pen = 90;
      this.score = Math.max(0, this.score - pen);
      this.combo = Math.max(0, Math.floor(this.combo * 0.5));
      this.spankoStreak = 0;
      this.overspanks++;
      this.penalties++;

      const roast = OVERSPANK_CALLOUTS.firmNuclear[Math.floor(Math.random() * OVERSPANK_CALLOUTS.firmNuclear.length)];
      this.lastFeedbackText = `${roast} (-${pen} pts · Save nuclear power for SPANKO!)`;
      this.lastFeedbackColor = '#ffa94d';

      this._appendLog({
        type: 'overspank',
        model: modelMeta.label,
        zone: `${target.label} [FIRM]`,
        points: -pen,
        text: `🚨 OVERSPANK (-${pen} pts) · Nuclear slap (${Math.round(mom * 100)}%) on a FIRM zone`,
      });

      this._pickNextTarget(true, false);
      this.onEvent?.('overspank', { points: -pen, roast });
      return {
        inGame: true,
        hit: false,
        isOverspank: true,
        callout: roast,
        points: -pen,
        color: '#ffa94d',
        popupScale: 1.18,
      };
    }

    // 4. MOMENTUM MATCH EVALUATION (GENTLE vs FIRM vs SPANKO!)
    const matchedMomentum = mom >= tier.minMom && mom <= tier.maxMom;
    const momAccuracy = Math.max(0, 1 - Math.abs(mom - tier.idealMom) / 0.45);

    const dtSinceLast = this.lastHitTime > 0 ? now - this.lastHitTime : 1.0;
    this.lastHitTime = now;
    this.hits++;

    if (matchedMomentum) {
      this.perfectMatches++;
      this.combo = dtSinceLast < 1.65 ? this.combo + 1 : 1;
    } else {
      // Partial hit: doesn't zero out score, gently holds combo at 1
      this.combo = Math.max(1, Math.floor(this.combo * 0.6));
    }
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;

    // 4 Style Pillars
    const vigorScore = Math.min(100, Math.round(35 + mom * 65));
    const energyScore = dtSinceLast < 0.48 ? 100 : dtSinceLast < 0.85 ? 84 : 62;
    const alternated = this.lastSide && this.lastSide !== target.side;
    this.lastSide = target.side;
    const styleScore = Math.min(
      100,
      Math.round((matchedMomentum ? 55 : 22) + (isBullseye ? 28 : 12) + (alternated ? 14 : 4) + (cameraAngleBonus > 1.05 ? 10 : 0))
    );

    const isPanache = matchedMomentum && (tier.id === 'spanko' || momAccuracy > 0.72 || swipeSpeedPx > 480);
    const panacheScore = isPanache ? Math.min(100, Math.round(74 + momAccuracy * 26)) : Math.round(25 + momAccuracy * 35);
    if (isPanache) this.panacheCount++;

    const blend = (prev, next) => (this.hits === 1 ? next : prev * 0.52 + next * 0.48);
    this.pillars.vigor = blend(this.pillars.vigor, vigorScore);
    this.pillars.energy = blend(this.pillars.energy, energyScore);
    this.pillars.style = blend(this.pillars.style, styleScore);
    this.pillars.panache = blend(this.pillars.panache, panacheScore);

    // Bonus for cleanly avoiding an active Red Cross decoy on the other cheek!
    const avoidedHazard = Boolean(this.hazardZone);

    // Build Fever gauge
    if (this.feverTimer <= 0) {
      const feverGain = (matchedMomentum ? 17 : 6) + (isPanache ? 10 : 0) + (avoidedHazard ? 8 : 0);
      this.fever = Math.min(100, this.fever + feverGain);
      if (this.fever >= 100) {
        this.feverTimer = 6.0;
        this.onEvent?.('fever_start', {});
      }
    }

    const comboMult = Math.min(8, 1 + Math.floor(this.combo / 2) * 0.5);
    const feverMult = this.feverTimer > 0 ? 2.0 : 1.0;
    const tierBase = tier.id === 'spanko' ? 210 : tier.id === 'firm' ? 160 : 150;
    const matchMult = matchedMomentum ? 1.15 + momAccuracy * 0.45 : 0.42;
    const panacheMult = isPanache ? 1.35 : 1.0;
    const hazardBonus = avoidedHazard ? 80 : 0;

    const points = Math.round(
      (tierBase * matchMult * comboMult * feverMult * panacheMult * cameraAngleBonus) + hazardBonus
    );
    this.score += points;

    // Track sequential SPANKO! streak (grows SPANKO! label bigger & bigger up to 1.92x cap!)
    let popupScale = 1.0;
    if (tier.id === 'spanko' && matchedMomentum) {
      this.spankoStreak++;
      this.lastSpankoTime = now;
      popupScale = Math.min(1.92, 1.08 + (this.spankoStreak - 1) * 0.21);
    } else if (!matchedMomentum) {
      this.spankoStreak = 0;
    }

    // Pick crystal-clear callout explaining momentum match & panache!
    let callout;
    let color = tier.cssColor;
    if (!matchedMomentum) {
      if (tier.id === 'gentle') callout = tier.wrongCallout;
      else if (tier.id === 'spanko') callout = tier.wrongCallout;
      else callout = mom < tier.minMom ? tier.wrongLowCallout : tier.wrongHighCallout;
      color = '#ffe066';
    } else if (tier.id === 'spanko' && this.spankoStreak >= 2) {
      if (this.spankoStreak >= 5) {
        callout = `👑 GODLIKE SPANKO ×${this.spankoStreak}!!`;
        color = '#ffd43b';
      } else if (this.spankoStreak === 4) {
        callout = `💥 ULTRA SPANKO ×4!!`;
        color = '#ffd43b';
      } else if (this.spankoStreak === 3) {
        callout = `🔥 MEGA SPANKO ×3!!`;
        color = '#ff47a3';
      } else {
        callout = `⚡ SPANKO ×2!!`;
        color = '#ff47a3';
      }
      if (avoidedHazard) callout = `${callout} (DODGED ✕!)`;
    } else if (this.feverTimer > 0) {
      callout = `🔥 FEVER ${tier.label}!`;
      color = '#ffd43b';
      if (tier.id === 'spanko') popupScale = Math.max(popupScale, 1.25);
    } else {
      callout = tier.hitCallouts[Math.floor(Math.random() * tier.hitCallouts.length)];
      if (avoidedHazard) callout = `${callout} (DODGED ✕!)`;
    }

    this.lastFeedbackText = `${callout} · +${points} pts (${tier.label} · ${Math.round(mom * 100)}% power)`;
    this.lastFeedbackColor = color;

    this._appendLog({
      type: 'party_hit',
      model: modelMeta.label,
      zone: `${target.label} [${tier.label}]`,
      points,
      combo: this.combo,
      panache: isPanache,
      text: `${target.label} [${tier.label}] → +${points} pts (×${this.combo}${matchedMomentum ? ' ✓MATCH' : ' ~OFF-POWER'}${isPanache ? ' ✨PANACHE' : ''})`,
    });

    // Advance immediately to next target zone & tier!
    this._pickNextTarget(true, false);

    return {
      inGame: true,
      hit: true,
      matchedMomentum,
      isPanache,
      tierId: tier.id,
      points,
      callout,
      color,
      combo: this.combo,
      popupScale,
      spankoStreak: this.spankoStreak,
    };
  }

  step(dt) {
    this.pulseClock += dt;
    if (!this.active) return;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.zoneTimer += dt;

    // Emit dramatic final countdown ticks: 3 SPANKO! -> 2 SPANKO! -> 1 SPANKO!
    const secCeil = Math.ceil(this.timeLeft);
    if (secCeil >= 1 && secCeil <= 3 && secCeil < this.lastCountdownSec) {
      this.lastCountdownSec = secCeil;
      this.onEvent?.('countdown', { seconds: secCeil });
    }

    if (this.hazardZone) {
      this.hazardTimer -= dt;
      if (this.hazardTimer <= 0) {
        this.hazardZone = null;
      }
    }

    if (this.feverTimer > 0) {
      this.feverTimer = Math.max(0, this.feverTimer - dt);
      this.fever = (this.feverTimer / 6.0) * 100;
    } else {
      this.fever = Math.max(0, this.fever - dt * 4.2);
    }

    if (this.zoneTimer > 4.8) {
      this._pickNextTarget(false, false);
    }

    if (this.timeLeft <= 0) {
      this.stopRound(true);
    }
  }

  getTargetShaderState() {
    const pulse = 0.68 + 0.32 * Math.sin(this.pulseClock * 9.0);
    const hazPulse = 0.72 + 0.28 * Math.sin(this.pulseClock * 13.0);
    return {
      primary:
        this.active && this.currentZone && this.currentTier
          ? {
              center: this.currentZone.center,
              radius: this.currentZone.radius * (0.94 + 0.08 * Math.sin(this.pulseClock * 9.0)),
              pulse,
              color: this.feverTimer > 0 ? 0xffd43b : this.currentTier.colorHex,
              tier: this.currentTier,
              zone: this.currentZone,
            }
          : null,
      hazard:
        this.active && this.hazardZone
          ? {
              center: this.hazardZone.center,
              radius: this.hazardZone.radius * 0.96,
              pulse: hazPulse,
              color: HAZARD_CONFIG.colorHex,
              zone: this.hazardZone,
            }
          : null,
    };
  }

  getSnapshot() {
    return {
      active: this.active,
      timeLeft: this.timeLeft,
      score: Math.round(this.score),
      combo: this.combo,
      bestCombo: this.bestCombo,
      hits: this.hits,
      panacheCount: this.panacheCount,
      penalties: this.penalties,
      fever: this.fever,
      feverActive: this.feverTimer > 0,
      pillars: { ...this.pillars },
      zone: this.currentZone,
      tier: this.currentTier,
      hazardZone: this.hazardZone,
      lastMomentum: this.lastMomentum,
      lastFeedbackText: this.lastFeedbackText,
      lastFeedbackColor: this.lastFeedbackColor,
    };
  }

  _appendLog(entry) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    this.log.unshift({
      ...entry,
      timeStr: `${hh}:${mm}:${ss}`,
      iso: now.toISOString(),
    });
    if (this.log.length > 300) this.log.length = 300;
    this._saveLog();
    this.onEvent?.('log_updated', this.log);
  }

  getPartySuperlatives() {
    const board = this.leaderboard;
    if (!board.length) {
      const hasDisp = (this.partyStats.peakDispMm || 0) > 0;
      return {
        mostPanache: null,
        longestCombo: null,
        biggestMenace: null,
        hardestWallop: hasDisp
          ? { initials: this.partyStats.peakDispHolder || '---', value: `${Math.round(this.partyStats.peakDispMm)} mm` }
          : null,
      };
    }
    let bestPanache = board[0];
    let bestCombo = board[0];
    let bestMenace = board[0];
    let bestWallop = board[0];

    for (const row of board) {
      if ((row.panacheCount || 0) > (bestPanache.panacheCount || 0)) bestPanache = row;
      if ((row.bestCombo || 0) > (bestCombo.bestCombo || 0)) bestCombo = row;
      if ((row.penalties || 0) > (bestMenace.penalties || 0)) bestMenace = row;
      if ((row.peakDispMm || 0) > (bestWallop.peakDispMm || 0)) bestWallop = row;
    }

    return {
      mostPanache: { initials: bestPanache.initials || 'SPK', value: `✨ ${bestPanache.panacheCount || 0}` },
      longestCombo: { initials: bestCombo.initials || 'SPK', value: `×${bestCombo.bestCombo || 0}` },
      biggestMenace: (bestMenace.penalties || 0) > 0
        ? { initials: bestMenace.initials || 'SPK', value: `🚨 ${bestMenace.penalties}` }
        : { initials: '---', value: 'All Angels' },
      hardestWallop: {
        initials: bestWallop.peakDispMm ? (bestWallop.initials || 'SPK') : (this.partyStats.peakDispHolder || 'SPK'),
        value: `${Math.round(bestWallop.peakDispMm || this.partyStats.peakDispMm || 0)} mm`,
      },
    };
  }

  clearLeaderboard() {
    this.leaderboard = [];
    this._saveLeaderboard();
    this.partyStats = {
      totalSpanks: 0,
      guysSpanked: 0,
      gyalsSpanked: 0,
      totalRounds: 0,
      peakDispMm: 0,
      peakDispHolder: '---',
    };
    this._saveStats();
    this.onEvent?.('board_updated', { leaderboard: this.leaderboard, newEntryId: null });
  }

  clearLog() {
    this.log = [];
    this._saveLog();
    this.onEvent?.('log_updated', this.log);
  }

  exportBirthdayReportText() {
    const lines = [
      '========================================================',
      "  🎂 SPANKO'S BIRTHDAY BASH — ARCADE HIGH SCORES & LOG",
      `  Exported: ${new Date().toLocaleString()}`,
      '========================================================',
      '',
      '🏆 ARCADE LEADERBOARD (3-LETTER INITIALS)',
      '--------------------------------------------------------',
    ];
    if (!this.leaderboard.length) {
      lines.push('  (No scores recorded yet)');
    } else {
      this.leaderboard.forEach((row, idx) => {
        lines.push(
          `  #${String(idx + 1).padEnd(2)} [${row.initials}]  ${String(row.score).padStart(6)} pts  [${row.grade} ${row.title}]  ${row.modelLabel}  Hits:${row.hits}  Combo:x${row.bestCombo}  Panache:${row.panacheCount}  Penalties:${row.penalties || 0}`
        );
      });
    }
    lines.push('', '📜 OFFICIAL CHRONOLOGICAL SPANK LOG', '--------------------------------------------------------');
    if (!this.log.length) {
      lines.push('  (No events yet)');
    } else {
      for (const item of this.log) {
        lines.push(`  [${item.timeStr}] ${item.text}`);
      }
    }
    lines.push('');
    return lines.join('\n');
  }
}
