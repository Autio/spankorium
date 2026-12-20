/**
 * WebcamSpankController (v2 — Ballistic Impulse + Anti-Torso / Anti-Hover Filter)
 *
 * Parallel physical-to-digital spank controller for pullataikina bun dough,
 * clothes heaps, or pillows with strict false-positive immunity for crowded rooms:
 *  - Stationary hands, resting paddles, and slow hovering/aiming produce ZERO hits
 *    (requires a sharp ballistic onset surge dE/dt above rolling baseline!)
 *  - Human torsos / shoulders in the upper frame & global table shake are measured
 *    separately and filtered out automatically
 *  - Diffuse whole-frame flashes (auto-exposure / person blocking a lamp) are rejected
 *  - Independent Left & Right cheek FSMs allow rapid two-handed alternating spanks
 *    while rejecting lift-off / pull-back double triggers
 *  - Live PiP calibration canvas with 6-zone buttock overlay, motion heatmap,
 *    active party targets + red-cross hazard sync, and live filter badge
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Fast 60 FPS Full-Frame Skin-Oval Face Detector (works in EVERY browser with zero ML downloads!)
 * Scans the upper 68% of the 96x72 frame for compact skin-toned oval clusters with
 * eye-region internal luminance contrast (dark eyes/brows inside brighter skin cheeks/forehead).
 * Supplements native Chrome FaceDetector API when available.
 */
export function detectFacesHeuristic({ W, H, frame, lumaGrid, skinMask, visitedBuf, queueBuf }) {
  const visited = visitedBuf || new Uint8Array(W * H);
  const queue = queueBuf || new Int32Array(W * H);
  visited.fill(0);

  const maxFaceY = Math.floor(H * 0.68);
  const faces = [];

  for (let sy = 1; sy < maxFaceY; sy++) {
    const rowOff = sy * W;
    for (let sx = 2; sx < W - 2; sx++) {
      const sIdx = rowOff + sx;
      if (visited[sIdx] || !skinMask[sIdx]) continue;

      let qHead = 0, qTail = 0;
      queue[qTail++] = sIdx;
      visited[sIdx] = 1;

      let area = 0;
      let minX = sx, maxX = sx, minY = sy, maxY = sy;
      let sumX = 0, sumY = 0;

      while (qHead < qTail) {
        const idx = queue[qHead++];
        const py = (idx / W) | 0;
        const px = idx - py * W;
        area++;
        sumX += px;
        sumY += py;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;

        if (px > 1) { const n = idx - 1; if (!visited[n] && skinMask[n]) { visited[n] = 1; queue[qTail++] = n; } }
        if (px + 1 < W - 1) { const n = idx + 1; if (!visited[n] && skinMask[n]) { visited[n] = 1; queue[qTail++] = n; } }
        if (py > 0) { const n = idx - W; if (!visited[n] && skinMask[n]) { visited[n] = 1; queue[qTail++] = n; } }
        if (py + 1 < maxFaceY) { const n = idx + W; if (!visited[n] && skinMask[n]) { visited[n] = 1; queue[qTail++] = n; } }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      // Face-sized skin oval in upper frame: ~8..30px wide, ~9..34px tall, aspect ratio ~0.58..1.38
      if (area < 45 || area > 720 || bw < 7 || bh < 8) continue;
      const aspect = bw / bh;
      const fillRatio = area / Math.max(1, bw * bh);
      if (aspect < 0.56 || aspect > 1.38 || fillRatio < 0.44) continue;

      // Check internal eye-band luminance contrast (faces have darker eyes/brows inside brighter skin!)
      const eyeY0 = minY + Math.floor(bh * 0.22);
      const eyeY1 = minY + Math.floor(bh * 0.58);
      let darkCount = 0;
      let innerSum = 0;
      let innerN = 0;
      for (let y = eyeY0; y <= eyeY1; y++) {
        for (let x = minX + 1; x < maxX; x++) {
          const l = lumaGrid[y * W + x];
          innerSum += l;
          innerN++;
        }
      }
      const meanL = innerN > 0 ? innerSum / innerN : 128;
      for (let y = eyeY0; y <= eyeY1; y++) {
        for (let x = minX + 1; x < maxX; x++) {
          if (lumaGrid[y * W + x] < meanL - 18) darkCount++;
        }
      }
      const hasEyeContrast = innerN > 6 && darkCount >= Math.max(2, Math.floor(innerN * 0.06));
      const isUpperHead = (sumY / area) < H * 0.48;
      if (!hasEyeContrast && !isUpperHead) continue;

      faces.push({
        kind: 'face',
        minX, maxX, minY, maxY,
        cx: sumX / area,
        cy: sumY / area,
        area,
      });
    }
  }
  faces.sort((a, b) => b.area - a.area);
  return faces.slice(0, 3);
}

/**
 * Pure connected-component object classifier across the camera frame.
 * Identifies & draws distinct bounding boxes for:
 *   - 'face'    : detected human faces (excluded from striking!)
 *   - 'body'    : wide/large torso or shoulders leaning into frame -> DISREGARDED!
 *   - 'flogger' : multi-tail frayed/splayed leather silhouette (lower solidity + wider distal fan / high fringe!)
 *   - 'whip'    : slender highly-elongated shaft -> tracks distal STRIKE TIP!
 *   - 'paddle'  : solid non-skin broad implement -> tracks striking blade!
 *   - 'hand'    : compact skin-toned moving cluster (outside face boxes!) -> tracks palm center!
 */
export function classifyMovingBlobs({
  W,
  H,
  roi,
  rx0,
  ry0,
  rx1,
  ry1,
  energyGrid,
  skinMask,
  faces = [],
  strictness = 1.15,
  visitedBuf,
  queueBuf,
}) {
  const visited = visitedBuf || new Uint8Array(W * H);
  const queue = queueBuf || new Int32Array(W * H);
  visited.fill(0);

  const roiArea = Math.max(40, (rx1 - rx0) * (ry1 - ry0));
  const roiW = Math.max(1, roi.w);
  const roiH = Math.max(1, roi.h);
  const topBandY = ry0 + 2;

  const bodies = [];
  const actors = []; // valid 'hand' | 'flogger' | 'whip' | 'paddle'

  // Helper: check if a point lies inside any detected FACE bounding box (padded slightly)
  const insideFace = (px, py) => {
    for (let f = 0; f < faces.length; f++) {
      const fb = faces[f];
      if (px >= fb.minX - 2 && px <= fb.maxX + 2 && py >= fb.minY - 2 && py <= fb.maxY + 2) return true;
    }
    return false;
  };

  for (let sy = ry0; sy < ry1; sy++) {
    const rowOff = sy * W;
    for (let sx = rx0; sx < rx1; sx++) {
      const sIdx = rowOff + sx;
      if (visited[sIdx] || energyGrid[sIdx] <= 0.02) continue;

      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = sIdx;
      visited[sIdx] = 1;

      let area = 0;
      let skinCount = 0;
      let edgeCount = 0; // boundary/perimeter pixel count (high on multi-tail floggers!)
      let faceOverlap = 0;
      let eSum = 0;
      let maxE = 0;
      let sumX = 0;
      let sumY = 0;
      let minX = sx, maxX = sx, minY = sy, maxY = sy;
      let topTouchMinX = W, topTouchMaxX = -1, topTouchCount = 0;
      let leftTouch = 0, rightTouch = 0;

      while (qHead < qTail) {
        const idx = queue[qHead++];
        const py = (idx / W) | 0;
        const px = idx - py * W;
        const e = energyGrid[idx];

        area++;
        eSum += e;
        if (e > maxE) maxE = e;
        sumX += px * e;
        sumY += py * e;
        if (skinMask[idx]) skinCount++;
        if (insideFace(px, py)) faceOverlap++;

        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;

        if (py <= topBandY) {
          topTouchCount++;
          if (px < topTouchMinX) topTouchMinX = px;
          if (px > topTouchMaxX) topTouchMaxX = px;
        }
        if (px <= rx0 + 1) leftTouch++;
        if (px >= rx1 - 2) rightTouch++;

        // Count empty 4-neighbors to measure fringe / multi-tail perimeter complexity!
        let activeNeighbors = 0;
        if (px > rx0) {
          const n = idx - 1;
          if (energyGrid[n] > 0.02) { activeNeighbors++; if (!visited[n]) { visited[n] = 1; queue[qTail++] = n; } }
        }
        if (px + 1 < rx1) {
          const n = idx + 1;
          if (energyGrid[n] > 0.02) { activeNeighbors++; if (!visited[n]) { visited[n] = 1; queue[qTail++] = n; } }
        }
        if (py > ry0) {
          const n = idx - W;
          if (energyGrid[n] > 0.02) { activeNeighbors++; if (!visited[n]) { visited[n] = 1; queue[qTail++] = n; } }
        }
        if (py + 1 < ry1) {
          const n = idx + W;
          if (energyGrid[n] > 0.02) { activeNeighbors++; if (!visited[n]) { visited[n] = 1; queue[qTail++] = n; } }
        }
        if (activeNeighbors < 4) edgeCount++;
      }

      if (area < 5) continue;

      const cx = sumX / (eSum || 1);
      const cy = sumY / (eSum || 1);
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const areaFrac = area / roiArea;
      const avgE = eSum / area;
      const skinRatio = skinCount / area;
      const topSpanFrac = topTouchCount > 0 ? (topTouchMaxX - topTouchMinX + 1) / roiW : 0;
      const solidity = area / Math.max(1, bw * bh);
      const fringeRatio = edgeCount / Math.max(1, area); // high for wispy multi-tail floggers!

      // If this moving blob overlaps a detected FACE, disregard it cleanly!
      if (faceOverlap / area > 0.42) {
        bodies.push({
          kind: 'body',
          minX, maxX, minY, maxY, cx, cy, area, areaFrac,
          pixelIndices: queue.slice(0, qTail),
        });
        continue;
      }

      // Second central moments (rotation-invariant principal axis & elongation!)
      let mu20 = 0, mu02 = 0, mu11 = 0;
      for (let k = 0; k < qTail; k++) {
        const idx = queue[k];
        const py = (idx / W) | 0;
        const px = idx - py * W;
        const dx = px - cx;
        const dy = py - cy;
        mu20 += dx * dx;
        mu02 += dy * dy;
        mu11 += dx * dy;
      }
      mu20 /= area;
      mu02 /= area;
      mu11 /= area;

      const trace = mu20 + mu02;
      const diff = mu20 - mu02;
      const disc = Math.sqrt(Math.max(0, diff * diff + 4 * mu11 * mu11));
      const lam1 = Math.max(0.25, 0.5 * (trace + disc));
      const lam2 = Math.max(0.25, 0.5 * (trace - disc));
      const elongation = Math.sqrt(lam1 / lam2);
      const angle = 0.5 * Math.atan2(2 * mu11, diff);
      const axX = Math.cos(angle);
      const axY = Math.sin(angle);
      const perpX = -axY;
      const perpY = axX;

      // Determine the 2 extreme endpoints along the principal axis (base vs distal strike tip!)
      let minProj = Infinity, maxProj = -Infinity;
      let endAx = cx, endAy = cy, endBx = cx, endBy = cy;
      for (let k = 0; k < qTail; k++) {
        const idx = queue[k];
        const py = (idx / W) | 0;
        const px = idx - py * W;
        const proj = (px - cx) * axX + (py - cy) * axY;
        if (proj < minProj) { minProj = proj; endAx = px; endAy = py; }
        if (proj > maxProj) { maxProj = proj; endBx = px; endBy = py; }
      }

      const roiCenterX = roi.x + roiW * 0.5;
      const roiCenterY = roi.y + roiH * 0.58;
      const borderScore = (px, py) => {
        const edgePen =
          (py <= ry0 + 3 ? 28 : 0) +
          (leftTouch > rightTouch && px <= rx0 + 3 ? 24 : 0) +
          (rightTouch > leftTouch && px >= rx1 - 4 ? 24 : 0);
        const distCenter = Math.hypot((px - roiCenterX) / roiW, (py - roiCenterY) / roiH);
        return -edgePen - distCenter * 14 + (py / roiH) * 6;
      };
      const pickB = borderScore(endBx, endBy) >= borderScore(endAx, endAy);
      const tipX = pickB ? endBx : endAx;
      const tipY = pickB ? endBy : endAy;
      const baseX = pickB ? endAx : endBx;
      const baseY = pickB ? endAy : endBy;

      // Measure proximal (handle end) vs distal (strike end) transverse spread to spot FLOGGER fans!
      const tipSign = pickB ? 1 : -1;
      let proxMinP = Infinity, proxMaxP = -Infinity;
      let distMinP = Infinity, distMaxP = -Infinity;
      let proxN = 0, distN = 0;
      const span = Math.max(1, maxProj - minProj);
      for (let k = 0; k < qTail; k++) {
        const idx = queue[k];
        const py = (idx / W) | 0;
        const px = idx - py * W;
        const along = ((px - cx) * axX + (py - cy) * axY) * tipSign; // -span/2 (base) .. +span/2 (tip)
        const perp = (px - cx) * perpX + (py - cy) * perpY;
        if (along < -span * 0.08) {
          if (perp < proxMinP) proxMinP = perp;
          if (perp > proxMaxP) proxMaxP = perp;
          proxN++;
        } else if (along > span * 0.08) {
          if (perp < distMinP) distMinP = perp;
          if (perp > distMaxP) distMaxP = perp;
          distN++;
        }
      }
      const proxSpread = proxN > 1 ? Math.max(1, proxMaxP - proxMinP) : 1;
      const distSpread = distN > 1 ? Math.max(1, distMaxP - distMinP) : 1;
      const fanRatio = distSpread / proxSpread;

      // --- MULTI-CLASS CLASSIFICATION: BODY vs FLOGGER vs WHIP vs PADDLE vs HAND ---
      const maxActorArea = 0.38 / Math.max(0.75, Math.min(1.25, strictness * 0.92));
      const isWideTopTorso = topSpanFrac > 0.30 && elongation < 1.95 && bh > roiH * 0.16;
      const isHugeBodyMass = areaFrac > maxActorArea && elongation < 2.25;
      const isSlowBroadSway = bw > roiW * 0.62 && bh > roiH * 0.42 && avgE < 0.62;

      if (isWideTopTorso || isHugeBodyMass || isSlowBroadSway) {
        bodies.push({
          kind: 'body',
          minX, maxX, minY, maxY, cx, cy, area, areaFrac,
          pixelIndices: queue.slice(0, qTail),
        });
        continue;
      }

      // Distinguish HAND vs FLOGGER vs WHIP vs PADDLE!
      let kind = 'hand';
      const isNonSkin = skinRatio < 0.26;
      const isSplayedFlogger = isNonSkin && area >= 14 && (
        (fanRatio >= 1.38 && fringeRatio >= 0.42) ||
        (solidity < 0.48 && fringeRatio >= 0.56 && elongation < 3.4)
      );
      const isSlenderWhip = (isNonSkin && elongation >= 2.65) || elongation >= 3.2;
      const isSolidPaddle = isNonSkin && !isSplayedFlogger && !isSlenderWhip && area >= 10;

      if (isSplayedFlogger) kind = 'flogger';
      else if (isSlenderWhip) kind = 'whip';
      else if (isSolidPaddle) kind = 'paddle';
      else kind = 'hand';

      // Track distal tip for whips (82%), fanned tip zone for floggers (68%), blade center for paddles (52%), palm for hands (30%)!
      const tipBias = kind === 'whip' ? 0.82 : kind === 'flogger' ? 0.68 : kind === 'paddle' ? 0.52 : 0.30;
      const trackX = cx * (1 - tipBias) + tipX * tipBias;
      const trackY = cy * (1 - tipBias) + tipY * tipBias;

      actors.push({
        kind,
        minX, maxX, minY, maxY,
        cx, cy,
        baseX, baseY,
        tipX, tipY,
        trackX, trackY,
        u: clamp((trackX - roi.x) / roiW, 0.03, 0.97),
        v: clamp((trackY - roi.y) / roiH, 0.03, 0.97),
        area,
        areaFrac,
        eSum,
        avgE,
        maxE,
        elongation,
        solidity,
        fringeRatio,
        fanRatio,
        skinRatio,
      });
    }
  }

  actors.sort((a, b) => b.eSum - a.eSum);
  return { actors, bodies };
}

function createSideTracker() {
  return {
    state: 'ARMED', // 'ARMED' | 'RISING' | 'COOLDOWN'
    baseline: 0.02, // slow rolling energy floor (cancels hovering/aiming hand!)
    prevEnergy: 0,
    peakEnergy: 0,
    peakImpulse: 0,
    peakSpeed: 0,
    peakSlope: 0,
    peakU: 0.5,
    peakV: 0.5,
    peakVx: 0,
    peakVy: 0,
    riseStartMs: 0,
    lastFireMs: 0,
    prevU: 0.5,
    prevV: 0.5,
    prevMs: 0,
    smoothVx: 0,
    smoothVy: 0,
  };
}

export class WebcamSpankController {
  constructor({ previewCanvas, onSpank, onTelemetry, onStatus }) {
    this.previewCanvas = previewCanvas;
    this.previewCtx = previewCanvas.getContext('2d');
    this.onSpank = onSpank;
    this.onTelemetry = onTelemetry;
    this.onStatus = onStatus;

    this.anaW = 96;
    this.anaH = 72;
    this.anaCanvas = document.createElement('canvas');
    this.anaCanvas.width = this.anaW;
    this.anaCanvas.height = this.anaH;
    this.anaCtx = this.anaCanvas.getContext('2d', { willReadFrequently: true });

    this.prevLuma = new Float32Array(this.anaW * this.anaH);
    this.hasPrevFrame = false;
    this.heatBuffer = new Float32Array(this.anaW * this.anaH);
    // Pre-allocated buffers for 60 FPS zero-GC body-ignoring hand & implement tracker
    this.energyGrid = new Float32Array(this.anaW * this.anaH);
    this.skinMask = new Uint8Array(this.anaW * this.anaH);
    this._visitedBuf = new Uint8Array(this.anaW * this.anaH);
    this._queueBuf = new Int32Array(this.anaW * this.anaH);
    this.detectedActors = [];
    this.detectedBodies = [];
    this.detectedFaces = [];
    this.lastDetectedKind = null;
    this.nativeFaceDetector = typeof window !== 'undefined' && 'FaceDetector' in window
      ? new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 })
      : null;
    this.nativeFaces = [];
    this.lastNativeFaceMs = 0;
    this._nativeFaceBusy = false;

    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;

    this.stream = null;
    this.active = false;
    this.rafId = null;
    this.deviceId = '';

    this.config = {
      sensitivity: 1.15,     // [0.4 .. 2.6]
      strictness: 1.15,      // [0.5 .. 1.8] ballistic & torso/hover rejection strictness
      roiScale: 0.64,        // [0.38 .. 0.94]
      roiCenterX: 0.50,      // [0.20 .. 0.80]
      roiCenterY: 0.60,      // [0.20 .. 0.85] biased slightly lower so upper frame torsos stay outside ROI!
      mirrorX: true,
      flipY: false,          // normal webcam orientation for public web (1-click ↕ flips upside down for table mounts!)
      shakeReject: true,
      bodyFilter: true,      // connected-component torso rejection + hand/implement tip lock!
      autoImplement: false,  // optionally auto-switch 3D implement (Hand vs Whip/Paddle) from camera!
      micSync: false,
    };

    this.left = createSideTracker();
    this.right = createSideTracker();

    this.micCtx = null;
    this.micAnalyser = null;
    this.micData = null;
    this.micBaseline = 0.015;
    this.micPeak = 0;

    this.ripples = [];
    this.partyHighlight = null;
    this.livePeakMomentum = 0;
    this.lastTelemetryMs = 0;
    this.lastPrevFrameMs = 0;

    // Live HUD filter readout on the PiP preview
    this.filterBadgeText = 'READY';
    this.filterBadgeColor = '#69db7c';
    this.filterBadgeUntil = 0;
  }

  async listCameras() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  }

  setConfig(key, value) {
    if (key in this.config) {
      this.config[key] = value;
      if (key === 'mirrorX' || key === 'flipY') {
        this.hasPrevFrame = false;
      }
    }
  }

  setPartyHighlight(highlight) {
    this.partyHighlight = highlight;
  }

  async start(deviceId = this.deviceId) {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.onStatus?.('Webcam API unavailable in this browser/context.', true);
      return false;
    }

    this.stop();
    this.deviceId = deviceId || '';

    const videoConstraints = {
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 60 },
    };
    if (this.deviceId) videoConstraints.deviceId = { exact: this.deviceId };

    try {
      this.onStatus?.('Requesting webcam access…', false);
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: this.config.micSync,
      });

      this.video.srcObject = this.stream;
      await this.video.play();

      if (this.config.micSync && this.stream.getAudioTracks().length > 0) {
        this._setupMicAnalyser(this.stream);
      }

      this.active = true;
      this.hasPrevFrame = false;
      this.heatBuffer.fill(0);
      this.left = createSideTracker();
      this.right = createSideTracker();

      const trackLabel = this.stream.getVideoTracks()[0]?.label || 'Webcam';
      this.onStatus?.(`Live · ${trackLabel.slice(0, 30)}`, false);

      this._loop();
      return true;
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied — allow webcam access and retry.'
          : `Camera error: ${err?.message || err}`;
      this.onStatus?.(msg, true);
      return false;
    }
  }

  _setupMicAnalyser(stream) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.micCtx = new AudioCtx();
      const src = this.micCtx.createMediaStreamSource(stream);
      this.micAnalyser = this.micCtx.createAnalyser();
      this.micAnalyser.fftSize = 512;
      this.micData = new Uint8Array(this.micAnalyser.fftSize);
      src.connect(this.micAnalyser);
    } catch {
      this.micAnalyser = null;
    }
  }

  stop() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.micCtx) {
      this.micCtx.close().catch(() => {});
      this.micCtx = null;
      this.micAnalyser = null;
    }
    this.hasPrevFrame = false;
  }

  _getROIRect(w, h) {
    const rw = w * this.config.roiScale;
    const rh = rw * 0.72;
    const rx = clamp(w * this.config.roiCenterX - rw * 0.5, 4, w - rw - 4);
    const ry = clamp(h * this.config.roiCenterY - rh * 0.5, 4, h - rh - 4);
    return { x: rx, y: ry, w: rw, h: rh };
  }

  _setFilterBadge(text, color, now, durationMs = 550) {
    this.filterBadgeText = text;
    this.filterBadgeColor = color;
    this.filterBadgeUntil = now + durationMs;
  }

  _sampleMicLevel() {
    if (!this.micAnalyser || !this.micData) return 0;
    this.micAnalyser.getByteTimeDomainData(this.micData);
    let sumSq = 0;
    for (let i = 0; i < this.micData.length; i++) {
      const v = (this.micData[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.micData.length);
    this.micBaseline = this.micBaseline * 0.96 + rms * 0.04;
    const transient = Math.max(0, rms - this.micBaseline * 1.55);
    this.micPeak = Math.max(transient * 4.8, this.micPeak * 0.80);
    return clamp(this.micPeak, 0, 1);
  }

  _loop() {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(() => this._loop());
    if (this.video.readyState < 2) return;
    const now = performance.now();
    this._analyzeFrame(now);
    this._renderPreview(now);
  }

  _analyzeFrame(now) {
    const W = this.anaW;
    const H = this.anaH;
    const ctx = this.anaCtx;

    ctx.save();
    ctx.translate(this.config.mirrorX ? W : 0, this.config.flipY ? H : 0);
    ctx.scale(this.config.mirrorX ? -1 : 1, this.config.flipY ? -1 : 1);
    ctx.drawImage(this.video, 0, 0, W, H);
    ctx.restore();

    const frame = ctx.getImageData(0, 0, W, H).data;
    const prev = this.prevLuma;
    const heat = this.heatBuffer;

    if (!this.hasPrevFrame) {
      for (let i = 0, p = 0; i < W * H; i++, p += 4) {
        prev[i] = 0.299 * frame[p] + 0.587 * frame[p + 1] + 0.114 * frame[p + 2];
      }
      this.hasPrevFrame = true;
      this.lastPrevFrameMs = now;
      return;
    }

    const frameDt = clamp((now - this.lastPrevFrameMs) / 1000, 0.010, 0.12);
    this.lastPrevFrameMs = now;

    const roi = this._getROIRect(W, H);
    const rx0 = Math.floor(roi.x);
    const ry0 = Math.floor(roi.y);
    const rx1 = Math.min(W - 1, Math.ceil(roi.x + roi.w));
    const ry1 = Math.min(H - 1, Math.ceil(roi.y + roi.h));
    const midX = roi.x + roi.w * 0.5;

    // Pass 1: Per-pixel luminance delta + outer-border shake + upper-frame torso monitor
    let bgSum = 0, bgCount = 0;
    let torsoSum = 0, torsoCount = 0;
    const deltas = new Float32Array(W * H);

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const inBorderY = y < 5 || y >= H - 5;
      const inTorsoZone = y < Math.max(8, ry0 - 2);
      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        const p = idx * 4;
        const luma = 0.299 * frame[p] + 0.587 * frame[p + 1] + 0.114 * frame[p + 2];
        const diff = Math.abs(luma - prev[idx]);
        prev[idx] = luma;
        deltas[idx] = diff;

        if (inBorderY || x < 5 || x >= W - 5) {
          bgSum += diff;
          bgCount++;
        }
        if (inTorsoZone) {
          torsoSum += diff;
          torsoCount++;
        }
      }
    }

    const bgShake = bgCount > 0 ? bgSum / bgCount : 0;
    const upperTorsoDelta = torsoCount > 0 ? torsoSum / torsoCount : 0;
    const strict = this.config.strictness;

    // Strong noise + shake + upper-torso background rejection floor!
    const shakeSub = this.config.shakeReject ? bgShake * (1.55 * strict) : 0;
    const torsoSub = upperTorsoDelta > 7.5 ? (upperTorsoDelta - 7.5) * (0.55 * strict) : 0;
    const pixelFloor = 15.0 + shakeSub + torsoSub;

    // Pass 2: Build full-frame YCbCr skin mask (for Face + Hand detection!) & ROI motion energy grid
    const energyGrid = this.energyGrid;
    const skinMask = this.skinMask;
    energyGrid.fill(0);
    skinMask.fill(0);

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const inRoiY = y >= ry0 && y < ry1;
      const vNorm = inRoiY ? clamp((y - roi.y) / Math.max(1, roi.h), 0, 1) : 0;
      const topGuard = vNorm < 0.08 ? 0.55 : 1.0;

      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        const p4 = idx * 4;
        const r = frame[p4], g = frame[p4 + 1], b = frame[p4 + 2];
        const luma = prev[idx];
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        if (luma > 42 && cb >= 77 && cb <= 128 && cr >= 132 && cr <= 176) {
          skinMask[idx] = 1;
        }

        if (!inRoiY || x < rx0 || x >= rx1) continue;
        const raw = deltas[idx] - pixelFloor;
        if (raw <= 0) {
          heat[idx] *= 0.78;
          continue;
        }
        energyGrid[idx] = Math.min(1.0, raw / 50.0) * topGuard;
      }
    }

    // Pass 2B: Full-Frame Face Detection (hardware Chrome FaceDetector when available + fast skin-oval fallback!)
    if (this.nativeFaceDetector && !this._nativeFaceBusy && now - this.lastNativeFaceMs > 90) {
      this._nativeFaceBusy = true;
      this.lastNativeFaceMs = now;
      this.nativeFaceDetector.detect(this.anaCanvas).then((res) => {
        this.nativeFaces = (res || []).map((f) => {
          const bb = f.boundingBox;
          return {
            kind: 'face',
            minX: bb.x,
            minY: bb.y,
            maxX: bb.x + bb.width,
            maxY: bb.y + bb.height,
            cx: bb.x + bb.width * 0.5,
            cy: bb.y + bb.height * 0.5,
            area: bb.width * bb.height,
          };
        });
      }).catch(() => {}).finally(() => {
        this._nativeFaceBusy = false;
      });
    }

    const faces = this.nativeFaces.length > 0
      ? this.nativeFaces
      : detectFacesHeuristic({
          W, H, frame, lumaGrid: prev, skinMask,
          visitedBuf: this._visitedBuf,
          queueBuf: this._queueBuf,
        });
    this.detectedFaces = faces;

    // Synthesize upper-frame BODY bounding boxes directly below detected faces (so guest torsos above ROI show labeled boxes too!)
    const upperBodies = [];
    for (const f of faces) {
      const fw = f.maxX - f.minX + 1;
      const fh = f.maxY - f.minY + 1;
      const bodyMinY = Math.min(H - 4, Math.round(f.maxY + 1));
      const bodyMaxY = Math.min(H - 2, Math.round(f.maxY + fh * 2.2));
      const bodyMinX = Math.max(1, Math.round(f.cx - fw * 1.35));
      const bodyMaxX = Math.min(W - 2, Math.round(f.cx + fw * 1.35));
      if (bodyMaxY > bodyMinY + 4) {
        upperBodies.push({
          kind: 'body',
          minX: bodyMinX, maxX: bodyMaxX, minY: bodyMinY, maxY: bodyMaxY,
          cx: f.cx, cy: (bodyMinY + bodyMaxY) * 0.5,
          pixelIndices: [],
        });
      }
    }

    // Pass 3: Connected-Component Body Disregard + Hand / Flogger / Whip / Paddle Classification!
    let actors = [];
    let bodies = [];
    if (this.config.bodyFilter) {
      const cls = classifyMovingBlobs({
        W,
        H,
        roi,
        rx0,
        ry0,
        rx1,
        ry1,
        energyGrid,
        skinMask,
        faces,
        strictness: strict,
        visitedBuf: this._visitedBuf,
        queueBuf: this._queueBuf,
      });
      actors = cls.actors;
      bodies = cls.bodies;

      // Physically ERASE every pixel belonging to an ignored BODY / FACE-overlap blob!
      for (const b of bodies) {
        const pix = b.pixelIndices;
        for (let k = 0; k < pix.length; k++) {
          energyGrid[pix[k]] = 0;
        }
      }
      if (bodies.length > 0 && actors.length === 0) {
        this._setFilterBadge('🚫 BODY IGNORED', '#ff6b6b', now, 360);
      }
    }
    this.detectedActors = actors;
    this.detectedBodies = bodies.length > 0 ? bodies : upperBodies;

    // Pass 4: Accumulate ONLY surviving Hand & Implement motion into Left & Right cheeks!
    let sumEL = 0, sumUL = 0, sumVL = 0, activeL = 0;
    let sumER = 0, sumUR = 0, sumVR = 0, activeR = 0;

    for (let y = ry0; y < ry1; y++) {
      const rowOff = y * W;
      const vNorm = clamp((y - roi.y) / Math.max(1, roi.h), 0, 1);
      for (let x = rx0; x < rx1; x++) {
        const idx = rowOff + x;
        const e = energyGrid[idx];
        if (e <= 0) {
          heat[idx] *= 0.80;
          continue;
        }
        heat[idx] = Math.min(1.0, heat[idx] * 0.58 + e * 0.95);
        const uNorm = clamp((x - roi.x) / Math.max(1, roi.w), 0, 1);
        if (x < midX) {
          sumEL += e;
          sumUL += uNorm * e;
          sumVL += vNorm * e;
          activeL++;
        } else {
          sumER += e;
          sumUR += uNorm * e;
          sumVR += vNorm * e;
          activeR++;
        }
      }
    }

    for (let i = 0; i < heat.length; i++) heat[i] *= 0.91;

    const halfArea = Math.max(20, (roi.w * roi.h) * 0.5);
    const covL = activeL / halfArea;
    const covR = activeR / halfArea;
    const totalCov = (activeL + activeR) / (halfArea * 2);

    // Guard A: Auto-exposure / lamp shadow / person leaning torso across entire lens!
    if (totalCov > 0.78 && (upperTorsoDelta > 10 || bgShake > 8)) {
      this._setFilterBadge('FILTERED: TORSO / LIGHT', '#ffa94d', now, 450);
      this.left.prevEnergy *= 0.5;
      this.right.prevEnergy *= 0.5;
      return;
    }

    const energyL = (sumEL / halfArea) * 2.75 * this.config.sensitivity;
    const energyR = (sumER / halfArea) * 2.75 * this.config.sensitivity;

    // Prefer exact distal STRIKE TIP from classified Hand/Implement blob on each side when available!
    const actorL = actors.find((a) => a.u < 0.5);
    const actorR = actors.find((a) => a.u >= 0.5);
    const uL = actorL ? actorL.u : (sumEL > 0.001 ? sumUL / sumEL : 0.25);
    const vL = actorL ? actorL.v : (sumEL > 0.001 ? sumVL / sumEL : 0.50);
    const uR = actorR ? actorR.u : (sumER > 0.001 ? sumUR / sumER : 0.75);
    const vR = actorR ? actorR.v : (sumER > 0.001 ? sumVR / sumER : 0.50);

    const micBoost = this.config.micSync ? this._sampleMicLevel() : 0;

    // Step independent Left & Right ballistic spank detectors
    this._stepCheekFSM(this.left, 'L', energyL, uL, vL, covL, upperTorsoDelta, micBoost, frameDt, now);
    this._stepCheekFSM(this.right, 'R', energyR, uR, vR, covR, upperTorsoDelta, micBoost, frameDt, now);

    const instantMom = clamp(Math.max(energyL, energyR) * 0.80 + micBoost * 0.35, 0, 1);
    this.livePeakMomentum = Math.max(instantMom, this.livePeakMomentum * 0.90);

    // Stream live classified Hand / Implement STRIKE TIP (u, v, kind) at ~60 Hz to 3D arena!
    const leadActor = actors[0] || null;
    if (leadActor) this.lastDetectedKind = leadActor.kind;
    const totalE = sumEL + sumER;
    const trackEnergy = Math.max(energyL, energyR);
    const hasTrack = leadActor !== null || (totalE > 0.08 && trackEnergy > 0.08);
    const trackU = leadActor ? leadActor.u : (hasTrack ? clamp((sumUL + sumUR) / totalE, 0.04, 0.96) : null);
    const trackV = leadActor ? leadActor.v : (hasTrack ? clamp((sumVL + sumVR) / totalE, 0.04, 0.96) : null);
    const trackKind = leadActor ? leadActor.kind : null;

    if (now - this.lastTelemetryMs > 16) {
      this.lastTelemetryMs = now;
      this.onTelemetry?.({
        momentum: this.livePeakMomentum,
        leftEnergy: energyL,
        rightEnergy: energyR,
        shakeEnergy: bgShake,
        torsoEnergy: upperTorsoDelta,
        micLevel: micBoost,
        trackU,
        trackV,
        trackEnergy,
        trackKind,
        bodyIgnoredCount: bodies.length,
      });
    }
  }

  /**
   * Ballistic Impulse State Machine:
   *  - Stationary hand / paddle -> energy ~ 0, slope ~ 0 -> NEVER triggers!
   *  - Slow hovering/aiming hand or swaying torso -> baseline tracks it & onset slope fails -> FILTERED!
   *  - Crisp pat, firm smack, or sweeping paddle spank -> sharp impulse + fast onset slope -> FIRES ONCE!
   */
  _stepCheekFSM(tr, side, energy, u, v, coverage, upperTorsoDelta, micBoost, dt, now) {
    const strict = this.config.strictness;

    // Update pre-impact centroid sweep velocity
    if (tr.prevMs > 0 && energy > 0.05) {
      const vDt = Math.max(0.012, (now - tr.prevMs) / 1000);
      const vx = (u - tr.prevU) / vDt;
      const vy = (v - tr.prevV) / vDt;
      tr.smoothVx = tr.smoothVx * 0.45 + clamp(vx, -8, 8) * 0.55;
      tr.smoothVy = tr.smoothVy * 0.45 + clamp(vy, -8, 8) * 0.55;
    } else if (energy <= 0.04) {
      tr.smoothVx *= 0.55;
      tr.smoothVy *= 0.55;
    }
    tr.prevU = u;
    tr.prevV = v;
    tr.prevMs = now;

    // Rolling baseline adapts quickly enough to absorb continuous slow hover/jitter,
    // while staying low right before a sudden sharp spank impulse!
    const baseAlpha = tr.state === 'ARMED' ? clamp(dt * 3.8, 0.04, 0.22) : clamp(dt * 0.8, 0.01, 0.05);
    tr.baseline = tr.baseline * (1 - baseAlpha) + Math.min(energy, 0.55) * baseAlpha;

    const impulse = Math.max(0, energy - tr.baseline * 1.15) + micBoost * 0.30;
    const onsetSlope = (energy - tr.prevEnergy) / Math.max(0.012, dt); // energy units per second
    const speed = Math.hypot(tr.smoothVx, tr.smoothVy);
    tr.prevEnergy = energy;

    // Thresholds scaled by strictness (higher strictness demands crisper ballistic slap!)
    const trigImpulse = 0.20 * strict;
    const minOnsetSlope = 2.6 * strict; // rejects slow drift / stationary hand / gentle sway!
    const rearmEnergy = 0.12 * strict;
    const cooldownMs = 250;

    if (tr.state === 'COOLDOWN') {
      const elapsed = now - tr.lastFireMs;
      if ((elapsed > cooldownMs && impulse < rearmEnergy) || elapsed > 520) {
        tr.state = 'ARMED';
      }
      return;
    }

    if (tr.state === 'ARMED') {
      if (impulse >= trigImpulse) {
        // Guard B: Must have crisp ballistic onset slope (or strong mic slap transient)
        if (onsetSlope < minOnsetSlope && micBoost < 0.35) {
          this._setFilterBadge('FILTERED: HOVER / SLOW', '#74c0fc', now, 320);
          return;
        }
        // Guard C: Reject torso grazing top edge with very little penetration into the cheek
        if (upperTorsoDelta > 11 && v < 0.15 && impulse < trigImpulse * 1.8) {
          this._setFilterBadge('FILTERED: TORSO EDGE', '#ffa94d', now, 360);
          return;
        }
        // Guard D: Minimum spatial footprint (ignore tiny 2-pixel camera glitch)
        if (coverage < 0.018 && micBoost < 0.35) return;

        tr.state = 'RISING';
        tr.riseStartMs = now;
        tr.peakEnergy = energy;
        tr.peakImpulse = impulse;
        tr.peakSpeed = speed;
        tr.peakSlope = onsetSlope;
        tr.peakU = u;
        tr.peakV = v;
        tr.peakVx = tr.smoothVx;
        tr.peakVy = tr.smoothVy;
      }
    } else if (tr.state === 'RISING') {
      if (impulse >= tr.peakImpulse) {
        tr.peakImpulse = impulse;
        tr.peakEnergy = Math.max(tr.peakEnergy, energy);
        tr.peakSpeed = Math.max(tr.peakSpeed, speed);
        tr.peakSlope = Math.max(tr.peakSlope, onsetSlope);
        tr.peakU = u;
        tr.peakV = v;
        tr.peakVx = tr.smoothVx;
        tr.peakVy = tr.smoothVy;
      }

      const turnedOver = impulse < tr.peakImpulse * 0.82;
      const timedOut = now - tr.riseStartMs >= 68;
      if (turnedOver || timedOut) {
        tr.state = 'COOLDOWN';
        tr.lastFireMs = now;

        // Deduce GENTLE / FIRM / SPANKO! from impulse peak + ballistic onset crispness + sweep speed!
        const impTerm = clamp((tr.peakImpulse - 0.14) / 0.82, 0, 1);
        const speedTerm = clamp(tr.peakSpeed / 3.5, 0, 1);
        const slopeTerm = clamp((tr.peakSlope - 2.0) / 14.0, 0, 1);
        const momentum = clamp(
          0.14 + impTerm * 0.50 + slopeTerm * 0.22 + speedTerm * 0.24 + micBoost * 0.18,
          0.14,
          1.0
        );
        const swipeSpeedPx = tr.peakSpeed * 320 + impTerm * 380;

        const label = momentum >= 0.66 ? 'SPANKO!' : momentum >= 0.34 ? 'FIRM' : 'GENTLE';
        const color = momentum >= 0.66 ? '#ff47a3' : momentum >= 0.34 ? '#ffa94d' : '#48dbfb';

        this._setFilterBadge(`🔥 ${label} (${side})`, color, now, 550);

        this.ripples.push({
          u: tr.peakU,
          v: tr.peakV,
          color,
          bornMs: now,
          label,
        });

        this.onSpank?.({
          u: tr.peakU,
          v: tr.peakV,
          vx: tr.peakVx,
          vy: tr.peakVy,
          momentum,
          swipeSpeedPx,
          side,
          peakEnergy: tr.peakEnergy,
        });
      }
    }
  }

  _renderPreview(now) {
    const canvas = this.previewCanvas;
    const ctx = this.previewCtx;
    const W = canvas.width;
    const H = canvas.height;

    ctx.save();
    ctx.translate(this.config.mirrorX ? W : 0, this.config.flipY ? H : 0);
    ctx.scale(this.config.mirrorX ? -1 : 1, this.config.flipY ? -1 : 1);
    ctx.drawImage(this.video, 0, 0, W, H);
    ctx.restore();

    ctx.fillStyle = 'rgba(8, 10, 16, 0.22)';
    ctx.fillRect(0, 0, W, H);

    const roi = this._getROIRect(W, H);

    // Subtle shaded "Torso / Crowd Ignore Zone" above the ROI so user sees where humans are ignored!
    if (roi.y > 14) {
      ctx.fillStyle = 'rgba(10, 14, 24, 0.36)';
      ctx.fillRect(0, 0, W, roi.y - 2);
      ctx.font = '700 8.5px Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(180, 195, 220, 0.65)';
      ctx.fillText('TORSO / CROWD IGNORE ZONE', 7, 11);
    }

    // Live motion heatmap inside ROI
    const cellW = W / this.anaW;
    const cellH = H / this.anaH;
    const heat = this.heatBuffer;
    for (let j = 0; j < this.anaH; j += 2) {
      for (let i = 0; i < this.anaW; i += 2) {
        const val = heat[j * this.anaW + i];
        if (val < 0.14) continue;
        const alpha = Math.min(0.75, val * 0.78);
        ctx.fillStyle =
          val > 0.65
            ? `rgba(255, 71, 163, ${alpha})`
            : val > 0.35
              ? `rgba(255, 169, 77, ${alpha})`
              : `rgba(72, 219, 251, ${alpha})`;
        ctx.fillRect(i * cellW, j * cellH, cellW * 2.1, cellH * 2.1);
      }
    }

    // 6-zone buttock calibration grid + live party target / red-cross sync
    const halfW = roi.w * 0.5;
    const thirdH = roi.h / 3;

    const zoneDefs = [
      { id: 'L_UPPER', col: 0, row: 0 },
      { id: 'L_CROWN', col: 0, row: 1 },
      { id: 'L_LOWER', col: 0, row: 2 },
      { id: 'R_UPPER', col: 1, row: 0 },
      { id: 'R_CROWN', col: 1, row: 1 },
      { id: 'R_LOWER', col: 1, row: 2 },
    ];

    const ph = this.partyHighlight;
    for (const z of zoneDefs) {
      const zx = roi.x + z.col * halfW;
      const zy = roi.y + z.row * thirdH;
      if (ph && ph.targetZoneId === z.id) {
        ctx.fillStyle = `${ph.targetColor}44`;
        ctx.fillRect(zx + 1, zy + 1, halfW - 2, thirdH - 2);
        ctx.strokeStyle = ph.targetColor;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(zx + 1.5, zy + 1.5, halfW - 3, thirdH - 3);
      } else if (ph && ph.hazardZoneId === z.id) {
        ctx.fillStyle = 'rgba(255, 38, 56, 0.38)';
        ctx.fillRect(zx + 1, zy + 1, halfW - 2, thirdH - 2);
        ctx.strokeStyle = '#ff3b4e';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(zx + 8, zy + 6);
        ctx.lineTo(zx + halfW - 8, zy + thirdH - 6);
        ctx.moveTo(zx + halfW - 8, zy + 6);
        ctx.lineTo(zx + 8, zy + thirdH - 6);
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(roi.x, roi.y, roi.w, roi.h);
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(roi.x + halfW, roi.y);
    ctx.lineTo(roi.x + halfW, roi.y + roi.h);
    ctx.moveTo(roi.x, roi.y + thirdH);
    ctx.lineTo(roi.x + roi.w, roi.y + thirdH);
    ctx.moveTo(roi.x, roi.y + thirdH * 2);
    ctx.lineTo(roi.x + roi.w, roi.y + thirdH * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(240, 138, 108, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(roi.x + halfW * 0.52, roi.y + roi.h * 0.52, halfW * 0.44, roi.h * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(roi.x + halfW * 1.48, roi.y + roi.h * 0.52, halfW * 0.44, roi.h * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '700 9.5px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('L CHEEK', roi.x + 6, roi.y + 12);
    ctx.fillText('R CHEEK', roi.x + halfW + 6, roi.y + 12);
    ctx.restore();

    // Live Computer-Vision Labeled Bounding Boxes: FACE (gold), BODY (red dashed), HAND (cyan), FLOGGER / WHIP / PADDLE!
    const drawLabeledBox = (x, y, w, h, label, color, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = dashed ? 1.4 : 1.8;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      ctx.font = '800 8.5px JetBrains Mono, monospace';
      const lw = ctx.measureText(label).width + 8;
      const ly = Math.max(0, y - 12);
      ctx.fillStyle = 'rgba(8, 10, 16, 0.84)';
      ctx.fillRect(x, ly, lw, 12);
      ctx.fillStyle = color;
      ctx.fillText(label, x + 4, ly + 9);
      ctx.restore();
    };

    for (const b of this.detectedBodies) {
      drawLabeledBox(
        b.minX * cellW,
        b.minY * cellH,
        (b.maxX - b.minX + 1) * cellW,
        (b.maxY - b.minY + 1) * cellH,
        '🚫 BODY',
        '#ff5f6d',
        true
      );
    }

    for (const f of this.detectedFaces) {
      drawLabeledBox(
        f.minX * cellW,
        f.minY * cellH,
        (f.maxX - f.minX + 1) * cellW,
        (f.maxY - f.minY + 1) * cellH,
        '🙂 FACE',
        '#ffd43b',
        true
      );
    }

    const ACTOR_STYLE = {
      hand: { label: '🖐️ HAND', color: '#48dbfb' },
      flogger: { label: '🔥 FLOGGER', color: '#ff47a3' },
      whip: { label: '⚡ WHIP', color: '#ff77cc' },
      paddle: { label: '🏓 PADDLE', color: '#ffa94d' },
    };

    ctx.save();
    for (let i = 0; i < Math.min(2, this.detectedActors.length); i++) {
      const a = this.detectedActors[i];
      const st = ACTOR_STYLE[a.kind] || ACTOR_STYLE.hand;
      const bx = a.minX * cellW;
      const by = a.minY * cellH;
      const bw = (a.maxX - a.minX + 1) * cellW;
      const bh = (a.maxY - a.minY + 1) * cellH;
      const tx = a.trackX * cellW;
      const ty = a.trackY * cellH;

      drawLabeledBox(bx, by, bw, bh, st.label, st.color, false);

      if (a.kind !== 'hand') {
        // Draw implement handle-to-strike-tip axis vector!
        ctx.strokeStyle = 'rgba(255, 212, 59, 0.85)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(a.baseX * cellW, a.baseY * cellH);
        ctx.lineTo(a.tipX * cellW, a.tipY * cellH);
        ctx.stroke();
      }

      // Precision strike-tip bullseye reticle
      ctx.strokeStyle = st.color;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(tx, ty, 6.0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Impact ripples
    this.ripples = this.ripples.filter((r) => now - r.bornMs < 820);
    for (const r of this.ripples) {
      const t = (now - r.bornMs) / 820;
      const cx = roi.x + r.u * roi.w;
      const cy = roi.y + r.v * roi.h;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 6 + t * 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = r.color;
      ctx.font = '800 11px Inter, system-ui, sans-serif';
      ctx.fillText(r.label, cx - 22, cy - 10 - t * 14);
      ctx.restore();
    }

    // Live ballistic filter status badge in bottom-left corner of PiP
    const badgeText = now < this.filterBadgeUntil ? this.filterBadgeText : 'ARMED · HOVER SAFE';
    const badgeColor = now < this.filterBadgeUntil ? this.filterBadgeColor : '#69db7c';
    ctx.save();
    ctx.font = '800 9.5px JetBrains Mono, monospace';
    const tw = ctx.measureText(badgeText).width + 12;
    ctx.fillStyle = 'rgba(8, 10, 16, 0.84)';
    ctx.fillRect(6, H - 20, tw, 15);
    ctx.strokeStyle = badgeColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(6, H - 20, tw, 15);
    ctx.fillStyle = badgeColor;
    ctx.fillText(badgeText, 12, H - 9);
    ctx.restore();
  }
}
