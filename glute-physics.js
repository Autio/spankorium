/**
 * GluteSoftBodyPhysics — Coupled Multi-Layer Anatomical Soft-Body Physics Engine
 *
 * Framework-agnostic physics solver designed for realistic gluteal tissue simulation:
 *  Layer 1: Coupled bilateral lobe macro-oscillators with nonlinear Ogden-style stiffening,
 *           inter-gluteal cleft contact constraint, and contralateral shear coupling.
 *  Layer 2: 2D curvilinear damped elastic wave PDE (normal ripple + tangential dermal shear)
 *           with CFL-safe symplectic sub-stepping at 180 Hz.
 *  Layer 3: Volume-preserving Poisson bulge around localized indentations & compressions.
 *  Layer 4: Physiological dermal hyperemia (erythema/blush) field with delayed vasodilation
 *           bloom and exponential recovery, plus real-time mechanical telemetry.
 */

export const TISSUE_PRESETS = {
  firm: {
    label: 'Athletic / Firm',
    stiffness: 1.55,
    damping: 1.18,
    waveSpeed: 1.35,
    mass: 0.82,
    poissonBulge: 0.34,
    gravitySag: 0.45,
    coupling: 0.28,
    blushSensitivity: 0.85,
  },
  natural: {
    label: 'Natural',
    stiffness: 1.0,
    damping: 0.86,
    waveSpeed: 1.0,
    mass: 1.0,
    poissonBulge: 0.48,
    gravitySag: 0.78,
    coupling: 0.36,
    blushSensitivity: 1.0,
  },
  plush: {
    label: 'Plush / Soft',
    stiffness: 0.68,
    damping: 0.62,
    waveSpeed: 0.82,
    mass: 1.32,
    poissonBulge: 0.62,
    gravitySag: 1.15,
    coupling: 0.46,
    blushSensitivity: 1.15,
  },
  hyper: {
    label: 'Hyper-Elastic',
    stiffness: 0.56,
    damping: 0.34,
    waveSpeed: 1.15,
    mass: 1.18,
    poissonBulge: 0.72,
    gravitySag: 0.95,
    coupling: 0.54,
    blushSensitivity: 1.25,
  },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function createLobeState() {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    // Rotational tilt (pitch around X, yaw around Y, roll around Z) for natural droop/sway
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
  };
}

export class GluteSoftBodyPhysics {
  /**
   * @param {Object} meshData
   * @param {Float32Array} meshData.restPositions   (N * 3)
   * @param {Float32Array} meshData.restNormals     (N * 3)
   * @param {Float32Array} meshData.tangentsU       (N * 3)
   * @param {Float32Array} meshData.tangentsV       (N * 3)
   * @param {Float32Array} meshData.compliance      (N)     [0..1] anatomical soft-tissue thickness
   * @param {Float32Array} meshData.leftWeight      (N)     [0..1] left cheek lobe influence
   * @param {Float32Array} meshData.rightWeight     (N)     [0..1] right cheek lobe influence
   * @param {Float32Array} meshData.gridUV          (N * 2) [0..1, 0..1] posterior wave-grid coords
   * @param {Float32Array} meshData.gridMask        (N)     [0..1] weight for wave-grid & blush sampling
   * @param {Uint32Array|Uint16Array} meshData.indices
   * @param {{left: [number,number,number], right: [number,number,number]}} meshData.lobeCenters
   * @param {Object} [options]
   */
  constructor(meshData, options = {}) {
    this.restPos = new Float32Array(meshData.restPositions);
    this.restNrm = new Float32Array(meshData.restNormals);
    this.tanU = new Float32Array(meshData.tangentsU);
    this.tanV = new Float32Array(meshData.tangentsV);
    this.compliance = new Float32Array(meshData.compliance);
    this.leftWeight = new Float32Array(meshData.leftWeight);
    this.rightWeight = new Float32Array(meshData.rightWeight);
    this.frontPouchWeight = meshData.frontPouchWeight
      ? new Float32Array(meshData.frontPouchWeight)
      : new Float32Array(this.compliance.length);
    this.hasFrontPouch = meshData.model?.gender === 'male';
    this.pouchCenter = meshData.pouchCenter || [0, -0.114 * (meshData.heightScale || 1.0), -0.095];

    this.bustLeftWeight = meshData.bustLeftWeight
      ? new Float32Array(meshData.bustLeftWeight)
      : new Float32Array(this.compliance.length);
    this.bustRightWeight = meshData.bustRightWeight
      ? new Float32Array(meshData.bustRightWeight)
      : new Float32Array(this.compliance.length);
    this.hasBust = meshData.model?.gender === 'female';
    this.bustScale = clamp((meshData.model?.bustSize || 0.058) / 0.058, 0.78, 1.32);
    this.bustCenters = meshData.bustCenters || {
      left: [-0.072, 0.316 * (meshData.heightScale || 1.0), -0.078],
      right: [0.072, 0.316 * (meshData.heightScale || 1.0), -0.078],
    };
    this.gridUV = new Float32Array(meshData.gridUV);
    this.gridMask = new Float32Array(meshData.gridMask);
    this.indices = meshData.indices;
    this.lobeCenters = meshData.lobeCenters;
    this.heightScale = meshData.heightScale || 1.0;
    this.uSpan = 0.44 * (0.9 + 0.1 * ((meshData.model?.hipWidth || 0.170) / 0.170));

    this.vertexCount = this.restPos.length / 3;
    this.outPos = new Float32Array(this.restPos);
    this.outNrm = new Float32Array(this.restNrm);
    this.vertexStrain = new Float32Array(this.vertexCount);
    this.vertexSpeed = new Float32Array(this.vertexCount);
    this._prevPos = new Float32Array(this.restPos);

    // Garment elastic compression modifiers (updated by active underwear style)
    this.garmentStiffnessMul = 1.0;
    this.garmentDampingMul = 1.0;

    // Precompute active compliant vertices & triangles so full-body normal updates stay >100 FPS
    this._buildActiveRegion();

    // Physics parameters (defaults to Natural preset)
    this.params = { ...TISSUE_PRESETS.natural, ...(options.params || {}) };

    // Fixed-step accumulator
    this.fixedDt = 1 / 180;
    this.accumulator = 0;
    this.simTime = 0;

    // Layer 1: Bilateral lobe oscillators (+ male front pouch pendulum / female bilateral bust bounce)
    this.lobeL = createLobeState();
    this.lobeR = createLobeState();
    this.pouchLobe = createLobeState();
    this.bustL = createLobeState();
    this.bustR = createLobeState();

    // Pelvic external acceleration (driven by Walk / Hop / Shake motions)
    this.pelvisAccel = { x: 0, y: 0, z: 0 };
    this.pelvisOffset = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };

    // Layer 2: 2D surface elastic wave & tangential shear grid
    this.gridW = options.gridW || 56;
    this.gridH = options.gridH || 48;
    const cellCount = this.gridW * this.gridH;
    this.w = new Float32Array(cellCount);       // normal displacement
    this.wv = new Float32Array(cellCount);      // normal velocity
    this.wNext = new Float32Array(cellCount);
    this.su = new Float32Array(cellCount);      // tangential shear along U (horizontal)
    this.suv = new Float32Array(cellCount);
    this.sv = new Float32Array(cellCount);      // tangential shear along V (vertical)
    this.svv = new Float32Array(cellCount);

    // Precompute smooth boundary mask for the 2D PDE grid so waves reflect/damp softly at bony edges
    this.gridBoundary = new Float32Array(cellCount);
    for (let j = 0; j < this.gridH; j++) {
      const v = j / (this.gridH - 1);
      const edgeV = Math.sin(Math.PI * v);
      for (let i = 0; i < this.gridW; i++) {
        const u = i / (this.gridW - 1);
        const edgeU = Math.sin(Math.PI * u);
        // Subtle medial cleft stiffness ridge along u = 0.5
        const duCleft = (u - 0.5) / 0.065;
        const cleftStiffen = 1.0 - 0.38 * Math.exp(-duCleft * duCleft);
        this.gridBoundary[j * this.gridW + i] = Math.pow(edgeU * edgeV, 0.55) * cleftStiffen;
      }
    }

    // Layer 3: Active continuous contact (for poke/indent, grab/drag, squeeze)
    this.activePoke = null; // { u, v, depth, radius, tangentU, tangentV }
    this.activeGrab = null; // { side: -1|0|1, u, v, dx, dy, dz, strength }
    this.activeSqueeze = 0; // [0..1] bilateral inward compression

    // Layer 4: Physiological dermal hyperemia (blush) 2D texture buffer (64x64)
    this.blushSize = 64;
    const bCount = this.blushSize * this.blushSize;
    this.blushLatent = new Float32Array(bCount);  // absorbed impact energy waiting to bloom
    this.blushVisible = new Float32Array(bCount); // active visible erythema [0..1]
    this.blushPixels = new Uint8Array(bCount * 4);
    this.blushDirty = true;

    // Telemetry snapshot
    this.telemetry = {
      kineticEnergyMJ: 0,
      peakDisplacementMm: 0,
      peakStrainPct: 0,
      leftLobeZMm: 0,
      rightLobeZMm: 0,
      leftLobeYMm: 0,
      rightLobeYMm: 0,
      waveEnergy: 0,
      substepsPerFrame: 0,
    };

    // Apply initial equilibrium gravity sag immediately
    this._settleInitialGravity();
  }

  _buildActiveRegion() {
    const nVerts = this.vertexCount;
    const comp = this.compliance;
    const idx = this.indices;

    // Mark vertices that deform (posterior glute compliance, male front pouch, OR female bilateral bust)
    const fp = this.frontPouchWeight;
    const bL = this.bustLeftWeight;
    const bR = this.bustRightWeight;
    const isMoving = new Uint8Array(nVerts);
    const activeVertList = [];
    for (let i = 0; i < nVerts; i++) {
      if (comp[i] > 0.0005 || fp[i] > 0.0005 || bL[i] > 0.0005 || bR[i] > 0.0005) {
        isMoving[i] = 1;
        activeVertList.push(i);
      }
    }
    this.activeDeformVerts = new Uint32Array(activeVertList);

    // Find all triangles that include at least one deforming vertex, plus 1-ring boundary vertices
    const isTouchedVert = new Uint8Array(nVerts);
    const activeTriList = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      if (isMoving[a] || isMoving[b] || isMoving[c]) {
        isTouchedVert[a] = 1;
        isTouchedVert[b] = 1;
        isTouchedVert[c] = 1;
      }
    }
    // Include all incident triangles of touched vertices so boundary normals stay seamless
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      if (isTouchedVert[a] || isTouchedVert[b] || isTouchedVert[c]) {
        activeTriList.push(a, b, c);
      }
    }
    const normalVertList = [];
    for (let i = 0; i < nVerts; i++) {
      if (isTouchedVert[i]) normalVertList.push(i);
    }

    this.activeNormalTris = new Uint32Array(activeTriList);
    this.activeNormalVerts = new Uint32Array(normalVertList);
  }

  setGarmentSupport(stiffnessMul = 1.0, dampingMul = 1.0) {
    this.garmentStiffnessMul = clamp(stiffnessMul, 0.85, 1.5);
    this.garmentDampingMul = clamp(dampingMul, 0.85, 1.5);
  }

  _settleInitialGravity() {
    const effStiff = Math.max(0.35, this.params.stiffness * this.garmentStiffnessMul);
    const restY = -0.0115 * this.params.gravitySag * this.params.mass / effStiff;
    const restZ = 0.0038 * this.params.gravitySag * this.params.mass / effStiff;
    this.lobeL.y = restY;
    this.lobeR.y = restY;
    this.lobeL.z = restZ;
    this.lobeR.z = restZ;
    if (this.hasFrontPouch) {
      this.pouchLobe.y = -0.006 * this.params.gravitySag * this.params.mass / effStiff;
      this.pouchLobe.z = -0.002 * this.params.gravitySag * this.params.mass / effStiff;
    }
    if (this.hasBust) {
      const bRestY = -0.0075 * this.bustScale * this.params.gravitySag * this.params.mass / effStiff;
      const bRestZ = -0.0022 * this.bustScale * this.params.gravitySag * this.params.mass / effStiff;
      this.bustL.y = bRestY;
      this.bustR.y = bRestY;
      this.bustL.z = bRestZ;
      this.bustR.z = bRestZ;
    }
    this.writeDeformedMesh(0.016);
  }

  setPreset(presetName) {
    const preset = TISSUE_PRESETS[presetName];
    if (!preset) return;
    Object.assign(this.params, preset);
  }

  setParam(key, value) {
    if (key in this.params) {
      this.params[key] = value;
    }
  }

  reset() {
    this.lobeL = createLobeState();
    this.lobeR = createLobeState();
    this.pouchLobe = createLobeState();
    this.bustL = createLobeState();
    this.bustR = createLobeState();
    this.w.fill(0);
    this.wv.fill(0);
    this.su.fill(0);
    this.suv.fill(0);
    this.sv.fill(0);
    this.svv.fill(0);
    this.blushLatent.fill(0);
    this.blushVisible.fill(0);
    this.blushPixels.fill(0);
    this.blushDirty = true;
    this.activePoke = null;
    this.activeGrab = null;
    this.activeSqueeze = 0;
    this.pelvisAccel = { x: 0, y: 0, z: 0 };
    this._settleInitialGravity();
  }

  /**
   * Project a 3D surface hit point in local model space onto the posterior (u, v) wave grid.
   * Model orientation: posterior faces -Z, right hip is +X, left hip is -X, up is +Y.
   */
  worldPointToGridUV(x, y, z) {
    const yNorm = y / this.heightScale;
    const u = clamp(0.5 + x / this.uSpan, 0.04, 0.96);
    const v = clamp((yNorm + 0.27) / 0.42, 0.04, 0.96);
    return [u, v];
  }

  /**
   * Apply a sharp localized slap or impulse strike at a 3D surface point.
   * Excites BOTH the bilateral macro-lobe oscillator AND a localized concentric wave ripple
   * with tangential shear + physiological dermal blush bloom.
   */
  applySlap({ point, normal, tangentVelocity = [0, 0, 0], strength = 1.0, radius = 0.14 }) {
    const [u, v] = this.worldPointToGridUV(point[0], point[1], point[2]);
    const side = point[0] < 0 ? -1 : 1;
    const lobe = side < 0 ? this.lobeL : this.lobeR;
    const otherLobe = side < 0 ? this.lobeR : this.lobeL;

    const invMass = 1 / Math.max(0.45, this.params.mass);
    const s = clamp(strength, 0.15, 2.8);

    // 1. Macro-lobe impulse along inward surface normal + slight upward/lateral slap swing
    const nx = normal[0];
    const ny = normal[1];
    const nz = normal[2];

    const impulseMag = 0.72 * s * invMass;
    lobe.vx += (-nx * impulseMag + tangentVelocity[0] * 0.42 * invMass);
    lobe.vy += (-ny * impulseMag + 0.16 * s * invMass + tangentVelocity[1] * 0.42 * invMass);
    lobe.vz += (-nz * impulseMag + tangentVelocity[2] * 0.35 * invMass);

    // Rotational kick (torque around lobe center)
    const center = side < 0 ? this.lobeCenters.left : this.lobeCenters.right;
    const rx = point[0] - center[0];
    const ry = point[1] - center[1];
    lobe.vrx += (ry * -nz * 4.5 + 0.9) * s * invMass;
    lobe.vry += (-rx * -nz * 4.5) * s * invMass;
    lobe.vrz += (rx * 1.4 - ry * side * 1.2) * s * invMass;

    // Contralateral sympathetic jiggle across the natal cleft
    const cross = this.params.coupling * 0.35;
    otherLobe.vx += -nx * impulseMag * cross * 0.4;
    otherLobe.vy += (-ny * impulseMag + 0.12 * s * invMass) * cross;
    otherLobe.vz += -nz * impulseMag * cross * 0.75;

    // Female bilateral bust bounce reaction (direct tap bounce OR sympathetic torso jolt from a big rear spank!)
    if (this.hasBust) {
      const yN = point[1] / this.heightScale;
      const isBustHit = point[2] < -0.025 && Math.abs(point[0]) < 0.16 && yN > 0.21 && yN < 0.44;
      if (isBustHit) {
        const bSide = point[0] < 0 ? -1 : 1;
        const primary = bSide < 0 ? this.bustL : this.bustR;
        const secondary = bSide < 0 ? this.bustR : this.bustL;
        const kick = 0.85 * s * this.bustScale * invMass;
        primary.vx += (-nx * kick * 0.55 + tangentVelocity[0] * 0.45);
        primary.vy += (0.48 * s * this.bustScale * invMass + tangentVelocity[1] * 0.45);
        primary.vz += (0.68 * s * this.bustScale * invMass);
        primary.vrx += 3.8 * s * invMass;
        secondary.vy += 0.24 * s * this.bustScale * invMass;
        secondary.vz += 0.26 * s * this.bustScale * invMass;
      } else {
        // Sympathetic torso ripple from a vigorous rear spank!
        const jolt = 0.26 * s * this.bustScale * invMass;
        this.bustL.vz -= jolt;
        this.bustR.vz -= jolt;
        this.bustL.vy += jolt * 0.85;
        this.bustR.vy += jolt * 0.78;
        this.bustL.vx += side * jolt * 0.35;
        this.bustR.vx += side * jolt * 0.35;
      }
    }
    if (this.hasFrontPouch) {
      const yN = point[1] / this.heightScale;
      const isFrontHit = point[2] < -0.020 && Math.abs(point[0]) < 0.095 && yN > -0.22 && yN < 0.03;
      if (isFrontHit) {
        const kick = 1.05 * s * invMass;
        this.pouchLobe.vx += (-nx * kick * 0.65 + (Math.random() - 0.5) * 0.45 * s + tangentVelocity[0] * 0.55);
        this.pouchLobe.vy += (0.55 * s * invMass + tangentVelocity[1] * 0.45);
        this.pouchLobe.vz += (0.78 * s * invMass); // kicks inward (+Z) then springs outward (-Z)!
        this.pouchLobe.vrx += 5.2 * s * invMass;
        this.pouchLobe.vrz += (point[0] >= 0 ? -1 : 1) * 4.5 * s * invMass;
      } else {
        // Sympathetic shockwave from a hearty rear spank!
        this.pouchLobe.vz -= 0.28 * s * invMass;
        this.pouchLobe.vy += 0.22 * s * invMass;
        this.pouchLobe.vx += side * 0.14 * s * invMass;
      }
    }

    // 2. Inject crisp Mexican-hat / Gaussian wave impulse into 2D PDE grid
    //    Center depresses inward (-), immediate ring kicks outward (+) for volume conservation!
    const gw = this.gridW;
    const gh = this.gridH;
    const rad = clamp(radius, 0.06, 0.28);
    const invR2 = 1 / (rad * rad);
    const waveKick = 0.58 * s * invMass;
    const bulgeFactor = 0.42 * this.params.poissonBulge;

    for (let j = 1; j < gh - 1; j++) {
      const gv = j / (gh - 1);
      const dv = gv - v;
      for (let i = 1; i < gw - 1; i++) {
        const gu = i / (gw - 1);
        const du = gu - u;
        const r2 = du * du + dv * dv;
        if (r2 > rad * rad * 9.0) continue;

        const g = Math.exp(-r2 * invR2);
        // Mexican-hat profile: inward core, outward volume-preserving collar
        const profile = g * (1.0 - bulgeFactor * r2 * invR2);
        const idx = j * gw + i;
        const bMask = this.gridBoundary[idx];

        this.wv[idx] -= waveKick * profile * bMask;
        // Tangential slip along slap vector
        this.suv[idx] += (tangentVelocity[0] * 0.45 + side * 0.08 * s) * g * bMask;
        this.svv[idx] += (tangentVelocity[1] * 0.45 + 0.12 * s) * g * bMask;
      }
    }

    // 3. Deposit dermal hyperemia (blush) energy into erythema buffer
    this._depositBlush(u, v, s * 0.85 * this.params.blushSensitivity, rad * 1.15);
  }

  /**
   * Continuous poke / indentation (finger/probe pressing into soft tissue).
   */
  setPoke(poke) {
    if (!poke) {
      if (this.activePoke) {
        // Release rebound kick
        const { u, v, depth, radius } = this.activePoke;
        const gw = this.gridW;
        const gh = this.gridH;
        const invR2 = 1 / (radius * radius);
        for (let j = 1; j < gh - 1; j++) {
          const dv = j / (gh - 1) - v;
          for (let i = 1; i < gw - 1; i++) {
            const du = i / (gw - 1) - u;
            const r2 = du * du + dv * dv;
            if (r2 > radius * radius * 6) continue;
            const g = Math.exp(-r2 * invR2);
            const idx = j * gw + i;
            this.wv[idx] += depth * 8.5 * g * this.gridBoundary[idx];
          }
        }
      }
      this.activePoke = null;
      return;
    }

    const [u, v] = this.worldPointToGridUV(poke.point[0], poke.point[1], poke.point[2]);
    this.activePoke = {
      u,
      v,
      point: poke.point,
      normal: poke.normal,
      depth: clamp(poke.depth ?? 0.028, 0.005, 0.055),
      radius: clamp(poke.radius ?? 0.095, 0.04, 0.2),
      dragU: poke.dragU || 0,
      dragV: poke.dragV || 0,
    };

    // Subtle localized warmth/flush while indenting deeply
    this._depositBlush(u, v, 0.014 * this.params.blushSensitivity, this.activePoke.radius * 0.9);
  }

  /**
   * Continuous grab & drag (pulling and shearing tissue in 3D space).
   */
  setGrab(grab) {
    if (!grab) {
      this.activeGrab = null;
      return;
    }
    const [u, v] = this.worldPointToGridUV(grab.origin[0], grab.origin[1], grab.origin[2]);
    this.activeGrab = {
      u,
      v,
      side: grab.origin[0] < 0 ? -1 : 1,
      dx: clamp(grab.delta[0], -0.12, 0.12),
      dy: clamp(grab.delta[1], -0.12, 0.12),
      dz: clamp(grab.delta[2], -0.12, 0.12),
      strength: clamp(grab.strength ?? 1.0, 0.2, 2.0),
    };
  }

  /**
   * Bilateral squeeze (0..1) compressing both cheeks toward the medial plane.
   */
  setSqueeze(amount) {
    this.activeSqueeze = clamp(amount, 0, 1);
  }

  /**
   * Apply a pelvic inertia shock (e.g. jump landing / hop drop).
   */
  applyPelvicImpulse(ax, ay, az) {
    const invMass = 1 / Math.max(0.45, this.params.mass);
    // Tissue lags opposite to pelvic acceleration
    this.lobeL.vx -= ax * invMass;
    this.lobeL.vy -= ay * invMass;
    this.lobeL.vz -= az * invMass;
    this.lobeR.vx -= ax * invMass;
    this.lobeR.vy -= ay * invMass;
    this.lobeR.vz -= az * invMass;

    // Slight asymmetric natural organic phase difference (biological realism!)
    this.lobeL.vrx -= ay * 2.4 * invMass;
    this.lobeR.vrx -= ay * 2.25 * invMass;
    this.lobeL.vx -= ay * 0.14 * invMass;
    this.lobeR.vx += ay * 0.14 * invMass;

    // Hilarious lively spring-pendulum bounce on male athletic pouch during hops, walks & club dance beats!
    if (this.hasFrontPouch) {
      this.pouchLobe.vx -= (ax * 1.35 + (Math.sin(this.simTime * 7.3) * 0.18 * ay)) * invMass;
      this.pouchLobe.vy -= ay * 1.48 * invMass;
      this.pouchLobe.vz -= (az * 1.15 + ay * 0.32) * invMass;
      this.pouchLobe.vrx += ay * 3.8 * invMass;
      this.pouchLobe.vrz -= ax * 3.4 * invMass;
    }

    // Lively bilateral bust bounce on hops, walks, shakes & Berghain club dance beats!
    if (this.hasBust) {
      const bs = this.bustScale;
      this.bustL.vx -= (ax * 1.15 + ay * 0.18) * bs * invMass;
      this.bustR.vx -= (ax * 1.15 - ay * 0.18) * bs * invMass;
      this.bustL.vy -= ay * 1.45 * bs * invMass;
      this.bustR.vy -= ay * 1.38 * bs * invMass;
      this.bustL.vz -= (az * 1.05 + ay * 0.30) * bs * invMass;
      this.bustR.vz -= (az * 1.05 + ay * 0.28) * bs * invMass;
      this.bustL.vrx += ay * 3.2 * bs * invMass;
      this.bustR.vrx += ay * 3.0 * bs * invMass;
    }

    // Inject subtle broad wave across both lobes
    const gw = this.gridW;
    const gh = this.gridH;
    const mag = Math.hypot(ax, ay, az);
    if (mag > 0.05) {
      for (let j = 1; j < gh - 1; j++) {
        const gv = j / (gh - 1);
        for (let i = 1; i < gw - 1; i++) {
          const gu = i / (gw - 1);
          const idx = j * gw + i;
          // Higher amplitude in lower-outer quadrant of each cheek
          const dL = Math.hypot(gu - 0.30, gv - 0.42);
          const dR = Math.hypot(gu - 0.70, gv - 0.42);
          const lobeEnv = Math.exp(-dL * dL * 24) + Math.exp(-dR * dR * 24);
          this.wv[idx] -= ay * 0.11 * lobeEnv * this.gridBoundary[idx];
          this.svv[idx] -= ay * 0.18 * lobeEnv * this.gridBoundary[idx];
        }
      }
    }
  }

  setPelvisMotion(accel, offset) {
    this.pelvisAccel.x = accel.x || 0;
    this.pelvisAccel.y = accel.y || 0;
    this.pelvisAccel.z = accel.z || 0;
    this.pelvisOffset.x = offset.x || 0;
    this.pelvisOffset.y = offset.y || 0;
    this.pelvisOffset.z = offset.z || 0;
    this.pelvisOffset.rx = offset.rx || 0;
    this.pelvisOffset.ry = offset.ry || 0;
    this.pelvisOffset.rz = offset.rz || 0;
  }

  _depositBlush(u, v, intensity, radius) {
    const N = this.blushSize;
    const invR2 = 1 / (radius * radius);
    for (let j = 0; j < N; j++) {
      const bv = j / (N - 1);
      const dv = bv - v;
      for (let i = 0; i < N; i++) {
        const bu = i / (N - 1);
        const du = bu - u;
        const r2 = du * du + dv * dv;
        if (r2 > radius * radius * 6.5) continue;
        // Organic slight hand-like mottled falloff
        const organic = 0.88 + 0.12 * Math.sin(bu * 37 + bv * 29);
        const g = Math.exp(-r2 * invR2) * organic;
        const idx = j * N + i;
        this.blushLatent[idx] = Math.min(1.6, this.blushLatent[idx] + intensity * g);
      }
    }
    this.blushDirty = true;
  }

  /**
   * Advance the simulation by frameDt seconds using fixed 180 Hz sub-steps.
   */
  step(frameDt) {
    const dtClamped = clamp(frameDt, 0, 0.05);
    this.accumulator += dtClamped;

    let steps = 0;
    const maxSteps = 12;
    while (this.accumulator >= this.fixedDt && steps < maxSteps) {
      this._substep(this.fixedDt);
      this.accumulator -= this.fixedDt;
      this.simTime += this.fixedDt;
      steps++;
    }
    this.telemetry.substepsPerFrame = steps;

    // Update physiological dermal blush once per frame
    this._stepBlush(dtClamped);

    // Reconstruct deformed mesh positions, normals & telemetry
    this.writeDeformedMesh(dtClamped || this.fixedDt);
  }

  _substep(dt) {
    const p = this.params;
    const mass = Math.max(0.45, p.mass);
    const invMass = 1 / mass;

    // Base natural angular frequency squared (omega^2) and damping (2 * zeta * omega)
    const effStiff = p.stiffness * this.garmentStiffnessMul;
    const effDamp = p.damping * this.garmentDampingMul;
    const kBase = 148 * effStiff;
    const kVert = 165 * effStiff;
    const kLat = 130 * effStiff;
    const cBase = 9.2 * effDamp * Math.sqrt(effStiff * mass);

    // Equilibrium gravity droop target (+Z is posterior outward, -Y is downward)
    const gravY = -1.85 * p.gravitySag * mass;
    const gravZ = 0.56 * p.gravitySag * mass;

    // Update both bilateral lobes with inter-gluteal elastic coupling + nonlinear stiffening
    const lobes = [
      { s: this.lobeL, o: this.lobeR, sign: -1 },
      { s: this.lobeR, o: this.lobeL, sign: 1 },
    ];

    // Pre-snapshot positions for symmetric coupling forces
    const lx0 = this.lobeL.x, ly0 = this.lobeL.y, lz0 = this.lobeL.z;
    const rx0 = this.lobeR.x, ry0 = this.lobeR.y, rz0 = this.lobeR.z;

    for (let idx = 0; idx < 2; idx++) {
      const { s, sign } = lobes[idx];
      const ox = sign < 0 ? rx0 : lx0;
      const oy = sign < 0 ? ry0 : ly0;
      const oz = sign < 0 ? rz0 : lz0;

      // Nonlinear Ogden-like stiffening factor: stiffens smoothly at large strains
      const r2 = s.x * s.x + s.y * s.y + s.z * s.z;
      const nl = 1.0 + 420.0 * r2;

      // Restoring elastic spring forces
      let fx = -kLat * nl * s.x - cBase * s.vx;
      let fy = -kVert * nl * s.y - cBase * s.vy + gravY;
      let fz = -kBase * nl * s.z - cBase * s.vz + gravZ;

      // Pelvic acceleration inertial force (F = -m * a_pelvis)
      fx -= this.pelvisAccel.x * mass;
      fy -= this.pelvisAccel.y * mass;
      fz -= this.pelvisAccel.z * mass;

      // Inter-gluteal shear coupling across natal cleft
      const kCouple = 42 * p.coupling * p.stiffness;
      fx += kCouple * 0.45 * (ox - s.x);
      fy += kCouple * 0.90 * (oy - s.y);
      fz += kCouple * 0.75 * (oz - s.z);

      // Bilateral cleft contact constraint: cheeks cannot pass through the medial plane (x = 0)
      // Left lobe moves medially when x > 0; Right lobe moves medially when x < 0.
      const medialPenetration = (sign < 0 ? s.x : -s.x) - 0.011;
      if (medialPenetration > 0) {
        const contactPush = (1250 * p.stiffness * medialPenetration) + 18 * Math.max(0, sign < 0 ? s.vx : -s.vx);
        fx += sign * contactPush; // push outward away from medial plane x=0
        // Volume preservation: medial compression squeezes tissue slightly backward (+Z) and upward (+Y)
        fz += contactPush * 0.28 * p.poissonBulge;
        fy += contactPush * 0.14 * p.poissonBulge;
      }

      // Active bilateral squeeze
      if (this.activeSqueeze > 0.001) {
        const sq = this.activeSqueeze;
        fx += -sign * 4.8 * sq; // pull inward toward medial cleft
        fz += 1.2 * sq * p.poissonBulge; // slight posterior puff from compression
        fy += 0.55 * sq;
      }

      // Active grab force
      if (this.activeGrab) {
        const g = this.activeGrab;
        const weight = g.side === sign ? 1.0 : 0.24 * p.coupling;
        const pullK = 260 * g.strength * weight;
        fx += (g.dx - s.x) * pullK;
        fy += (g.dy - s.y) * pullK;
        fz += (g.dz - s.z) * pullK;
      }

      // Active poke pressure on macro lobe
      if (this.activePoke) {
        const pk = this.activePoke;
        const pkSide = pk.u < 0.5 ? -1 : 1;
        const wSide = pkSide === sign ? 1.0 : 0.18 * p.coupling;
        const pressForce = pk.depth * 95 * wSide;
        fx -= pk.normal[0] * pressForce;
        fy -= pk.normal[1] * pressForce;
        fz -= pk.normal[2] * pressForce;
      }

      // Symplectic Euler integration
      s.vx += fx * invMass * dt;
      s.vy += fy * invMass * dt;
      s.vz += fz * invMass * dt;

      s.x = clamp(s.x + s.vx * dt, -0.052, 0.052);
      s.y = clamp(s.y + s.vy * dt, -0.055, 0.055);
      s.z = clamp(s.z + s.vz * dt, -0.058, 0.058);

      // Rotational spring-damper coupled to linear velocity (natural secondary droop & sway)
      const kRot = 125 * p.stiffness;
      const cRot = 8.4 * p.damping * Math.sqrt(p.stiffness * mass);
      const targetRx = s.y * 5.2 - s.z * 2.1;
      const targetRy = -sign * s.z * 3.8 + s.x * 2.5;
      const targetRz = -sign * s.y * 2.8 - s.x * 3.2;

      s.vrx += (kRot * (targetRx - s.rx) - cRot * s.vrx) * dt;
      s.vry += (kRot * (targetRy - s.ry) - cRot * s.vry) * dt;
      s.vrz += (kRot * (targetRz - s.rz) - cRot * s.vrz) * dt;

      s.rx = clamp(s.rx + s.vrx * dt, -0.35, 0.35);
      s.ry = clamp(s.ry + s.vry * dt, -0.35, 0.35);
      s.rz = clamp(s.rz + s.vrz * dt, -0.35, 0.35);
    }

    // Lively spring-pendulum physics for male athletic pouch (bounces hilariously on dance/hop/walk/shake!)
    if (this.hasFrontPouch) {
      const pl = this.pouchLobe;
      const r2p = pl.x * pl.x + pl.y * pl.y + pl.z * pl.z;
      const nlp = 1.0 + 520.0 * r2p;
      const kP = 104 * effStiff;
      const cP = 5.2 * effDamp * Math.sqrt(effStiff * mass);

      let pfx = -kP * 0.85 * nlp * pl.x - cP * pl.vx - this.pelvisAccel.x * mass * 1.45;
      let pfy = -kP * 1.10 * nlp * pl.y - cP * pl.vy - 0.95 * p.gravitySag * mass - this.pelvisAccel.y * mass * 1.50;
      let pfz = -kP * 1.15 * nlp * pl.z - cP * pl.vz - 0.32 * p.gravitySag * mass - this.pelvisAccel.z * mass * 1.25;

      pl.vx += pfx * invMass * dt;
      pl.vy += pfy * invMass * dt;
      pl.vz += pfz * invMass * dt;

      pl.x = clamp(pl.x + pl.vx * dt, -0.036, 0.036);
      pl.y = clamp(pl.y + pl.vy * dt, -0.044, 0.044);
      pl.z = clamp(pl.z + pl.vz * dt, -0.042, 0.034);

      const kPR = 92 * effStiff;
      const cPR = 5.6 * effDamp * Math.sqrt(effStiff * mass);
      pl.vrx += (kPR * (-pl.y * 6.5 - pl.z * 2.8 - pl.rx) - cPR * pl.vrx) * dt;
      pl.vrz += (kPR * (pl.x * 6.8 - pl.rz) - cPR * pl.vrz) * dt;
      pl.rx = clamp(pl.rx + pl.vrx * dt, -0.45, 0.45);
      pl.rz = clamp(pl.rz + pl.vrz * dt, -0.45, 0.45);
    }

    // Coupled bilateral spring-damper physics for female bust (lively natural athletic bounce!)
    if (this.hasBust) {
      const bs = this.bustScale;
      const kB = (122 / Math.pow(bs, 0.45)) * effStiff;
      const cB = 5.8 * effDamp * Math.sqrt(effStiff * mass);
      const kCoupleB = 22 * p.coupling * effStiff;

      const blx0 = this.bustL.x, bly0 = this.bustL.y, blz0 = this.bustL.z;
      const brx0 = this.bustR.x, bry0 = this.bustR.y, brz0 = this.bustR.z;
      const bPair = [
        { s: this.bustL, ox: brx0, oy: bry0, oz: brz0, sign: -1 },
        { s: this.bustR, ox: blx0, oy: bly0, oz: blz0, sign: 1 },
      ];

      for (let idx = 0; idx < 2; idx++) {
        const { s, ox, oy, oz, sign } = bPair[idx];
        const r2b = s.x * s.x + s.y * s.y + s.z * s.z;
        const nlb = 1.0 + 480.0 * r2b;

        let bfx = -kB * 0.95 * nlb * s.x - cB * s.vx - this.pelvisAccel.x * mass * (1.28 * bs);
        let bfy = -kB * 1.12 * nlb * s.y - cB * s.vy - (1.12 * bs) * p.gravitySag * mass - this.pelvisAccel.y * mass * (1.42 * bs);
        let bfz = -kB * 1.18 * nlb * s.z - cB * s.vz - (0.34 * bs) * p.gravitySag * mass - this.pelvisAccel.z * mass * (1.18 * bs);

        // Gentle chest-wall coupling across sternum
        bfx += kCoupleB * 0.30 * (ox - s.x);
        bfy += kCoupleB * 0.72 * (oy - s.y);
        bfz += kCoupleB * 0.58 * (oz - s.z);

        s.vx += bfx * invMass * dt;
        s.vy += bfy * invMass * dt;
        s.vz += bfz * invMass * dt;

        s.x = clamp(s.x + s.vx * dt, -0.028 * bs, 0.028 * bs);
        s.y = clamp(s.y + s.vy * dt, -0.040 * bs, 0.040 * bs);
        s.z = clamp(s.z + s.vz * dt, -0.036 * bs, 0.028 * bs);

        const kBR = 105 * effStiff;
        const cBR = 6.2 * effDamp * Math.sqrt(effStiff * mass);
        s.vrx += (kBR * (-s.y * 5.8 - s.z * 2.2 - s.rx) - cBR * s.vrx) * dt;
        s.vrz += (kBR * (s.x * 4.5 - sign * s.y * 2.4 - s.rz) - cBR * s.vrz) * dt;
        s.rx = clamp(s.rx + s.vrx * dt, -0.38, 0.38);
        s.rz = clamp(s.rz + s.vrz * dt, -0.35, 0.35);
      }
    }

    // Layer 2: 2D Elastic Membrane Wave PDE + Tangential Shear
    this._substepWaveGrid(dt);
  }

  _substepWaveGrid(dt) {
    const gw = this.gridW;
    const gh = this.gridH;
    const p = this.params;

    const w = this.w;
    const wv = this.wv;
    const su = this.su;
    const suv = this.suv;
    const sv = this.sv;
    const svv = this.svv;
    const bMask = this.gridBoundary;

    // Grid spacing normalized in [0,1]; enforce strict CFL stability bound
    const dx = 1 / (gw - 1);
    const maxSafeC = 0.40 * dx / dt;
    const c = Math.min(maxSafeC, 1.35 * p.waveSpeed * Math.sqrt(p.stiffness / Math.max(0.45, p.mass)));
    const c2 = (c * c) / (dx * dx);

    const kRest = 175 * p.stiffness / Math.max(0.45, p.mass);
    const damp = 8.8 * p.damping;
    const shearC2 = c2 * 0.42;
    const shearRest = 210 * p.stiffness / Math.max(0.45, p.mass);
    const shearDamp = 11.5 * p.damping;

    const poke = this.activePoke;
    const grab = this.activeGrab;
    const poisson = p.poissonBulge;

    for (let j = 1; j < gh - 1; j++) {
      const row = j * gw;
      const gv = j / (gh - 1);
      for (let i = 1; i < gw - 1; i++) {
        const idx = row + i;
        const mask = bMask[idx];
        if (mask < 0.001) continue;

        // 5-point Laplacian for normal wave displacement
        const wC = w[idx];
        const lap = (w[idx - 1] + w[idx + 1] + w[idx - gw] + w[idx + gw] - 4 * wC);

        let fNorm = c2 * lap - kRest * wC - damp * wv[idx];

        // Tangential shear Laplacian + elastic restore
        const suC = su[idx];
        const svC = sv[idx];
        const lapU = su[idx - 1] + su[idx + 1] + su[idx - gw] + su[idx + gw] - 4 * suC;
        const lapV = sv[idx - 1] + sv[idx + 1] + sv[idx - gw] + sv[idx + gw] - 4 * svC;
        let fU = shearC2 * lapU - shearRest * suC - shearDamp * suv[idx];
        let fV = shearC2 * lapV - shearRest * svC - shearDamp * svv[idx];

        // Continuous poke indentation with Poisson rim bulge
        if (poke) {
          const gu = i / (gw - 1);
          const du = gu - poke.u;
          const dv = gv - poke.v;
          const r2 = du * du + dv * dv;
          const rad2 = poke.radius * poke.radius;
          if (r2 < rad2 * 7.5) {
            const g = Math.exp(-r2 / rad2);
            // Center indents inward (-depth); surrounding halo bulges outward (+poisson)
            const targetW = -poke.depth * g * (1.0 - 0.58 * poisson * (r2 / rad2));
            fNorm += (targetW - wC) * 480 * mask;
            // Radial outward skin displacement around the indent rim (volume displacement)
            const radialPush = poke.depth * 0.45 * poisson * g;
            fU += (du / Math.max(0.025, poke.radius)) * radialPush * 240 + poke.dragU * g * 180;
            fV += (dv / Math.max(0.025, poke.radius)) * radialPush * 240 + poke.dragV * g * 180;
          }
        }

        // Continuous grab surface traction
        if (grab) {
          const gu = i / (gw - 1);
          const du = gu - grab.u;
          const dv = gv - grab.v;
          const r2 = du * du + dv * dv;
          const rad2 = 0.022;
          if (r2 < rad2 * 6.0) {
            const g = Math.exp(-r2 / rad2) * grab.strength;
            // Pulling outward (+Z in model space is posterior outward normal)
            fNorm += (grab.dz * 0.55 - wC) * 320 * g * mask;
            fU += (grab.dx * 0.65 - suC) * 280 * g * mask;
            fV += (grab.dy * 0.65 - svC) * 280 * g * mask;
          }
        }

        // Symplectic velocity update
        wv[idx] += fNorm * dt;
        suv[idx] += fU * dt;
        svv[idx] += fV * dt;
      }
    }

    // Position integration pass (separate pass avoids order bias)
    for (let j = 1; j < gh - 1; j++) {
      const row = j * gw;
      for (let i = 1; i < gw - 1; i++) {
        const idx = row + i;
        const mask = bMask[idx];
        w[idx] = clamp((w[idx] + wv[idx] * dt) * (0.996 + 0.004 * mask), -0.048, 0.048);
        su[idx] = clamp((su[idx] + suv[idx] * dt) * (0.994 + 0.006 * mask), -0.04, 0.04);
        sv[idx] = clamp((sv[idx] + svv[idx] * dt) * (0.994 + 0.006 * mask), -0.04, 0.04);
      }
    }
  }

  _stepBlush(dt) {
    if (dt <= 0) return;
    const N = this.blushSize;
    const count = N * N;
    const lat = this.blushLatent;
    const vis = this.blushVisible;
    const pix = this.blushPixels;

    let anyActive = false;
    // Physiological vasodilation: latent impact blooms over ~0.35s, then fades softly over ~12s
    const bloomRate = 1.0 - Math.exp(-dt * 3.8);
    const decayRate = Math.exp(-dt * 0.14);

    for (let i = 0; i < count; i++) {
      let l = lat[i];
      let v = vis[i];
      if (l > 0.0005 || v > 0.0005) {
        const transfer = l * bloomRate;
        l -= transfer;
        v = Math.min(1.0, (v + transfer * 0.92) * decayRate);
        lat[i] = l < 0.0004 ? 0 : l;
        vis[i] = v < 0.0004 ? 0 : v;
        anyActive = true;
      }

      // Pack RGBA: R = erythema intensity, G = indentation warmth, B = micro-bloom, A = 255
      const idx4 = i * 4;
      const e = clamp(vis[i], 0, 1);
      pix[idx4] = Math.round(e * 255);
      pix[idx4 + 1] = Math.round(Math.pow(e, 1.4) * 255);
      pix[idx4 + 2] = Math.round(clamp(lat[i], 0, 1) * 255);
      pix[idx4 + 3] = 255;
    }

    if (anyActive) {
      this.blushDirty = true;
    }
  }

  _sampleGridBilinear(field, u, v) {
    const gw = this.gridW;
    const gh = this.gridH;
    const fx = clamp(u, 0, 1) * (gw - 1);
    const fy = clamp(v, 0, 1) * (gh - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;

    const r0 = y0 * gw;
    const r1 = y1 * gw;
    const v00 = field[r0 + x0];
    const v10 = field[r0 + x1];
    const v01 = field[r1 + x0];
    const v11 = field[r1 + x1];

    return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
  }

  /**
   * Combine Layer 1 (bilateral lobe oscillators + rotation) and Layer 2 (2D elastic wave + shear)
   * into the final deformed vertex positions, smooth normals, and strain metrics.
   */
  writeDeformedMesh(dt) {
    const nVerts = this.vertexCount;
    const restPos = this.restPos;
    const restNrm = this.restNrm;
    const tanU = this.tanU;
    const tanV = this.tanV;
    const outPos = this.outPos;
    const prevPos = this._prevPos;
    const comp = this.compliance;
    const lw = this.leftWeight;
    const rw = this.rightWeight;
    const gUV = this.gridUV;
    const gMask = this.gridMask;
    const strain = this.vertexStrain;
    const speed = this.vertexSpeed;

    const lL = this.lobeL;
    const lR = this.lobeR;
    const cL = this.lobeCenters.left;
    const cR = this.lobeCenters.right;
    const fp = this.frontPouchWeight;
    const pl = this.pouchLobe;
    const cP = this.pouchCenter;
    const hasPouch = this.hasFrontPouch;
    const bLw = this.bustLeftWeight;
    const bRw = this.bustRightWeight;
    const bL = this.bustL;
    const bR = this.bustR;
    const cbL = this.bustCenters.left;
    const cbR = this.bustCenters.right;
    const hasBust = this.hasBust;
    const invDt = dt > 1e-4 ? 1 / dt : 60;

    let maxDisp = 0;
    let maxStrain = 0;

    const activeVerts = this.activeDeformVerts;
    for (let k = 0; k < activeVerts.length; k++) {
      const i = activeVerts[k];
      const i3 = i * 3;
      const rx = restPos[i3];
      const ry = restPos[i3 + 1];
      const rz = restPos[i3 + 2];

      const c = comp[i];
      const wL = lw[i];
      const wR = rw[i];

      // Macro-lobe translation + subtle rotational shear around lobe center
      let dx = 0;
      let dy = 0;
      let dz = 0;

      if (wL > 0.0005) {
        const relX = rx - cL[0];
        const relY = ry - cL[1];
        const relZ = rz - cL[2];
        // Small-angle linearized rotation (cross product rot x rel)
        const rotX = lL.ry * relZ - lL.rz * relY;
        const rotY = lL.rz * relX - lL.rx * relZ;
        const rotZ = lL.rx * relY - lL.ry * relX;
        dx += (lL.x + rotX) * wL;
        dy += (lL.y + rotY) * wL;
        dz += (lL.z + rotZ) * wL;
      }

      if (wR > 0.0005) {
        const relX = rx - cR[0];
        const relY = ry - cR[1];
        const relZ = rz - cR[2];
        const rotX = lR.ry * relZ - lR.rz * relY;
        const rotY = lR.rz * relX - lR.rx * relZ;
        const rotZ = lR.rx * relY - lR.ry * relX;
        dx += (lR.x + rotX) * wR;
        dy += (lR.y + rotY) * wR;
        dz += (lR.z + rotZ) * wR;
      }

      // Layer 2: 2D elastic wave ripple + tangential dermal shear
      const gm = gMask[i];
      let waveDisp = 0;
      if (gm > 0.001) {
        const u = gUV[i * 2];
        const v = gUV[i * 2 + 1];
        const wVal = this._sampleGridBilinear(this.w, u, v) * gm;
        const suVal = this._sampleGridBilinear(this.su, u, v) * gm;
        const svVal = this._sampleGridBilinear(this.sv, u, v) * gm;
        waveDisp = Math.abs(wVal);

        dx += restNrm[i3] * wVal + tanU[i3] * suVal + tanV[i3] * svVal;
        dy += restNrm[i3 + 1] * wVal + tanU[i3 + 1] * suVal + tanV[i3 + 1] * svVal;
        dz += restNrm[i3 + 2] * wVal + tanU[i3 + 2] * suVal + tanV[i3 + 2] * svVal;
      }

      // Scale posterior glute deformation by anatomical compliance mask
      dx *= c;
      dy *= c;
      dz *= c;

      // Add dedicated male anterior athletic pouch spring-pendulum bounce!
      if (hasPouch) {
        const wp = fp[i];
        if (wp > 0.0005) {
          const relX = rx - cP[0];
          const relY = ry - cP[1];
          const relZ = rz - cP[2];
          const pRotX = -pl.rz * relY;
          const pRotY = pl.rz * relX - pl.rx * relZ;
          const pRotZ = pl.rx * relY;
          dx += (pl.x + pRotX) * wp;
          dy += (pl.y + pRotY) * wp;
          dz += (pl.z + pRotZ) * wp;
        }
      }

      // Add dedicated female bilateral bust spring-damper bounce!
      if (hasBust) {
        const wBL = bLw[i];
        if (wBL > 0.0005) {
          const relX = rx - cbL[0];
          const relY = ry - cbL[1];
          const relZ = rz - cbL[2];
          const rotX = -bL.rz * relY;
          const rotY = bL.rz * relX - bL.rx * relZ;
          const rotZ = bL.rx * relY;
          dx += (bL.x + rotX) * wBL;
          dy += (bL.y + rotY) * wBL;
          dz += (bL.z + rotZ) * wBL;
        }
        const wBR = bRw[i];
        if (wBR > 0.0005) {
          const relX = rx - cbR[0];
          const relY = ry - cbR[1];
          const relZ = rz - cbR[2];
          const rotX = -bR.rz * relY;
          const rotY = bR.rz * relX - bR.rx * relZ;
          const rotZ = bR.rx * relY;
          dx += (bR.x + rotX) * wBR;
          dy += (bR.y + rotY) * wBR;
          dz += (bR.z + rotZ) * wBR;
        }
      }

      const nx = rx + dx;
      const ny = ry + dy;
      const nz = rz + dz;

      // Velocity & strain telemetry
      const vx = (nx - prevPos[i3]) * invDt;
      const vy = (ny - prevPos[i3 + 1]) * invDt;
      const vz = (nz - prevPos[i3 + 2]) * invDt;
      prevPos[i3] = nx;
      prevPos[i3 + 1] = ny;
      prevPos[i3 + 2] = nz;

      outPos[i3] = nx;
      outPos[i3 + 1] = ny;
      outPos[i3 + 2] = nz;

      const dispMag = Math.hypot(dx, dy, dz);
      const localStrain = clamp((dispMag * 18.0 + waveDisp * 32.0), 0, 1.5);
      strain[i] = localStrain;
      speed[i] = Math.hypot(vx, vy, vz);

      if (dispMag > maxDisp) maxDisp = dispMag;
      if (localStrain > maxStrain) maxStrain = localStrain;
    }

    // Recompute smooth area-weighted vertex normals
    this._recomputeNormals();

    // Update live telemetry snapshot
    const m = this.params.mass;
    const keL = 0.5 * m * (lL.vx * lL.vx + lL.vy * lL.vy + lL.vz * lL.vz);
    const keR = 0.5 * m * (lR.vx * lR.vx + lR.vy * lR.vy + lR.vz * lR.vz);

    let waveE = 0;
    for (let k = 0; k < this.wv.length; k += 4) {
      waveE += this.wv[k] * this.wv[k];
    }
    waveE = (waveE / (this.wv.length / 4)) * 25;

    this.telemetry.kineticEnergyMJ = (keL + keR) * 1000 + waveE * 120;
    this.telemetry.peakDisplacementMm = maxDisp * 1000;
    this.telemetry.peakStrainPct = Math.min(100, maxStrain * 100);
    this.telemetry.leftLobeZMm = lL.z * 1000;
    this.telemetry.rightLobeZMm = lR.z * 1000;
    this.telemetry.leftLobeYMm = lL.y * 1000;
    this.telemetry.rightLobeYMm = lR.y * 1000;
    this.telemetry.waveEnergy = waveE;
  }

  _recomputeNormals() {
    const pos = this.outPos;
    const nrm = this.outNrm;
    const tris = this.activeNormalTris;
    const verts = this.activeNormalVerts;

    // Zero only active normal vertices
    for (let k = 0; k < verts.length; k++) {
      const v3 = verts[k] * 3;
      nrm[v3] = 0;
      nrm[v3 + 1] = 0;
      nrm[v3 + 2] = 0;
    }

    // Accumulate area-weighted face normals on active triangles
    for (let t = 0; t < tris.length; t += 3) {
      const ia = tris[t] * 3;
      const ib = tris[t + 1] * 3;
      const ic = tris[t + 2] * 3;

      const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
      const abx = pos[ib] - ax, aby = pos[ib + 1] - ay, abz = pos[ib + 2] - az;
      const acx = pos[ic] - ax, acy = pos[ic + 1] - ay, acz = pos[ic + 2] - az;

      const fx = aby * acz - abz * acy;
      const fy = abz * acx - abx * acz;
      const fz = abx * acy - aby * acx;

      nrm[ia] += fx; nrm[ia + 1] += fy; nrm[ia + 2] += fz;
      nrm[ib] += fx; nrm[ib + 1] += fy; nrm[ib + 2] += fz;
      nrm[ic] += fx; nrm[ic + 1] += fy; nrm[ic + 2] += fz;
    }

    // Normalize active vertices
    for (let k = 0; k < verts.length; k++) {
      const i = verts[k] * 3;
      const x = nrm[i], y = nrm[i + 1], z = nrm[i + 2];
      const len = Math.hypot(x, y, z);
      if (len > 1e-8) {
        const inv = 1 / len;
        nrm[i] = x * inv;
        nrm[i + 1] = y * inv;
        nrm[i + 2] = z * inv;
      } else {
        nrm[i] = this.restNrm[i];
        nrm[i + 1] = this.restNrm[i + 1];
        nrm[i + 2] = this.restNrm[i + 2];
      }
    }
  }
}
