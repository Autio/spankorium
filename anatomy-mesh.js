/**
 * Procedural Full-Body Anatomical Mannequin Mesh Generator (v3 — Men & Women Studio Sculpt)
 *
 * Sculpted 360-degree full-body human anatomy (both Women and Men):
 *  - High-resolution front AND back sampling (head/face, clavicles, bust or pecs,
 *    abdomen/navel/inguinal V-line, lumbar erector spinae, sacral triangle, oblique glutes,
 *    tight geometric intergluteal cleft, curved infragluteal fold, sculpted hands with
 *    palms/tapered fingers/thumbs, knees, calves, and standing feet)
 *  - 5 Full-Body Models: 3 Women (Aria, Sienna, Noa) + 2 Men (Marco, Leo)
 *  - 5 Anatomically Sculpted Bottom Shapes + Bottom Volume Scale
 *  - Crease-preserving Taubin smoothing + 3-step exact Newton-Raphson SDF projection
 *  - True 4-tap 3D SDF Ambient Occlusion baked per vertex
 *
 * Coordinate convention (meters):
 *   +Y = Superior (head ~+0.80, glutes ~-0.06, soles ~-0.88)
 *   +Z = Posterior (buttocks & back face +Z)
 *   -Z = Anterior  (face, chest/bust/pecs, abdomen face -Z)
 *   +X = Anatomical Right (viewer's right from behind)
 *   -X = Anatomical Left
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smin(a, b, k) {
  if (k <= 1e-6) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * h * k * (1 / 6);
}

function smax(a, b, k) {
  return -smin(-a, -b, k);
}

function sdEllipsoid(px, py, pz, rx, ry, rz) {
  const k0 = Math.hypot(px / rx, py / ry, pz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
  return (k0 * (k0 - 1.0)) / k1;
}

function sdCapsule(px, py, pz, ax, ay, az, bx, by, bz, r0, r1) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const abLen2 = abx * abx + aby * aby + abz * abz;
  const t = clamp((apx * abx + apy * aby + apz * abz) / (abLen2 || 1), 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const r = r0 + (r1 - r0) * t;
  return Math.hypot(px - cx, py - cy, pz - cz) - r;
}

function sdAnisoCapsule(px, py, pz, ax, ay, az, bx, by, bz, rx0, rz0, rx1, rz1) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const abLen2 = abx * abx + aby * aby + abz * abz;
  const t = clamp((apx * abx + apy * aby + apz * abz) / (abLen2 || 1), 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const rx = rx0 + (rx1 - rx0) * t;
  const rz = rz0 + (rz1 - rz0) * t;
  const ry = 0.5 * (rx + rz);
  return sdEllipsoid(px - cx, py - cy, pz - cz, rx, ry, rz);
}

// ---------------------------------------------------------------------------
// 1. Five Full-Body Model Archetypes (3 Women + 2 Men)
// ---------------------------------------------------------------------------
export const BODY_MODELS = {
  aria: {
    id: 'aria',
    gender: 'female',
    label: 'Aria',
    subtitle: 'Woman · Studio Balanced',
    tagline: 'Hourglass proportions · sculpted athletic tone',
    heightScale: 1.0,
    shoulderWidth: 0.178,
    waistWidth: 0.104,
    hipWidth: 0.168,
    chestWidth: 0.132,
    bustSize: 0.058,
    pecDepth: 0.0,
    thighScale: 0.99,
    armScale: 0.96,
    lordosis: 0.027,
    skinBase: 0xe3b59c,
    skinShadow: 0xb1765d,
    blushColor: 0xd94e4a,
    defaultPreset: 'natural',
    defaultUnderwear: 'cheeky',
    defaultTop: true,
    defaultShape: 'round',
    hairStyle: 'ponytail',
    hairColor: 0x362018,
    hairHighlight: 0x6f4331,
  },
  sienna: {
    id: 'sienna',
    gender: 'female',
    label: 'Sienna',
    subtitle: 'Woman · Curvy Hourglass',
    tagline: 'Fuller hips, bust & lush soft tissue',
    heightScale: 1.01,
    shoulderWidth: 0.178,
    waistWidth: 0.101,
    hipWidth: 0.188,
    chestWidth: 0.136,
    bustSize: 0.068,
    pecDepth: 0.0,
    thighScale: 1.10,
    armScale: 1.00,
    lordosis: 0.032,
    skinBase: 0xc2896a,
    skinShadow: 0x875138,
    blushColor: 0xc9423e,
    defaultPreset: 'plush',
    defaultUnderwear: 'cheeky',
    defaultTop: true,
    defaultShape: 'heart',
    hairStyle: 'wavyCascade',
    hairColor: 0x2a1410,
    hairHighlight: 0x7c3e26,
  },
  noa: {
    id: 'noa',
    gender: 'female',
    label: 'Noa',
    subtitle: 'Woman · Petite Dancer',
    tagline: 'Slender frame · agile responsive tone',
    heightScale: 0.94,
    shoulderWidth: 0.162,
    waistWidth: 0.095,
    hipWidth: 0.154,
    chestWidth: 0.122,
    bustSize: 0.050,
    pecDepth: 0.0,
    thighScale: 0.91,
    armScale: 0.90,
    lordosis: 0.025,
    skinBase: 0xecd0be,
    skinShadow: 0xc09078,
    blushColor: 0xe25c5c,
    defaultPreset: 'firm',
    defaultUnderwear: 'bikini',
    defaultTop: true,
    defaultShape: 'athletic',
    hairStyle: 'clubBob',
    hairColor: 0x18131a,
    hairHighlight: 0x452c4b,
  },
  marco: {
    id: 'marco',
    gender: 'male',
    label: 'Marco',
    subtitle: 'Man · Athletic Physique',
    tagline: 'Broad shoulders · toned pecs & firm glutes',
    heightScale: 1.05,
    shoulderWidth: 0.214,
    waistWidth: 0.136,
    hipWidth: 0.162,
    chestWidth: 0.164,
    bustSize: 0.0,
    pecDepth: 0.034,
    thighScale: 1.04,
    armScale: 1.14,
    lordosis: 0.017,
    skinBase: 0xd9a88b,
    skinShadow: 0xa26d52,
    blushColor: 0xd44b45,
    defaultPreset: 'firm',
    defaultUnderwear: 'boxer',
    defaultTop: false,
    defaultShape: 'athletic',
    hairStyle: 'undercut',
    hairColor: 0x1d1614,
    hairHighlight: 0x47362e,
  },
  leo: {
    id: 'leo',
    gender: 'male',
    label: 'Leo',
    subtitle: 'Man · Classic Solid',
    tagline: 'Broad strong build · fuller legs & lively bounce',
    heightScale: 1.04,
    shoulderWidth: 0.220,
    waistWidth: 0.148,
    hipWidth: 0.174,
    chestWidth: 0.172,
    bustSize: 0.0,
    pecDepth: 0.038,
    thighScale: 1.11,
    armScale: 1.20,
    lordosis: 0.018,
    skinBase: 0xc79274,
    skinShadow: 0x8e5c42,
    blushColor: 0xcf4640,
    defaultPreset: 'natural',
    defaultUnderwear: 'boxer',
    defaultTop: false,
    defaultShape: 'square',
    hairStyle: 'wavyCrop',
    hairColor: 0x5c3e26,
    hairHighlight: 0x9c7246,
  },
};

// ---------------------------------------------------------------------------
// 2. Five Anatomically Sculpted Bottom Shapes
// ---------------------------------------------------------------------------
export const BOTTOM_SHAPES = {
  round: {
    id: 'round',
    label: 'Round / Sculpted',
    desc: 'Graceful upper shelf, plump kissing medial cheeks & natural curved fold',
    cheekX: 0.068,
    cheekY: -0.064,
    cheekZ: 0.064,
    mainRx: 0.088,
    mainRy: 0.102,
    mainRz: 0.106,
    padX: 0.069,
    padY: -0.092,
    padZ: 0.072,
    padRx: 0.084,
    padRy: 0.072,
    padRz: 0.094,
    shelfX: 0.086,
    shelfY: -0.014,
    shelfZ: 0.044,
    shelfRx: 0.074,
    shelfRy: 0.074,
    shelfRz: 0.074,
    obliqueRoll: 0.22,
    medialTilt: 0.20,
    cleftFillet: 0.0052,
    foldFillet: 0.017,
    trochHollow: 0.0045,
    hipFlareAdd: 0.006,
    complianceBoost: 1.06,
  },
  heart: {
    id: 'heart',
    label: 'Heart / Teardrop',
    desc: 'Slender upper hip flaring into lush gravity-weighted lower fullness',
    cheekX: 0.073,
    cheekY: -0.074,
    cheekZ: 0.060,
    mainRx: 0.088,
    mainRy: 0.098,
    mainRz: 0.100,
    padX: 0.076,
    padY: -0.104,
    padZ: 0.079,
    padRx: 0.094,
    padRy: 0.078,
    padRz: 0.104,
    shelfX: 0.080,
    shelfY: -0.020,
    shelfZ: 0.034,
    shelfRx: 0.064,
    shelfRy: 0.066,
    shelfRz: 0.062,
    obliqueRoll: 0.28,
    medialTilt: 0.22,
    cleftFillet: 0.0050,
    foldFillet: 0.015,
    trochHollow: 0.003,
    hipFlareAdd: 0.015,
    complianceBoost: 1.15,
  },
  athletic: {
    id: 'athletic',
    label: 'Athletic / High',
    desc: 'Lifted taut gluteus maximus with sculpted lateral trochanteric hollow',
    cheekX: 0.066,
    cheekY: -0.054,
    cheekZ: 0.062,
    mainRx: 0.080,
    mainRy: 0.094,
    mainRz: 0.096,
    padX: 0.066,
    padY: -0.078,
    padZ: 0.065,
    padRx: 0.075,
    padRy: 0.064,
    padRz: 0.084,
    shelfX: 0.078,
    shelfY: -0.004,
    shelfZ: 0.044,
    shelfRx: 0.068,
    shelfRy: 0.068,
    shelfRz: 0.072,
    obliqueRoll: 0.26,
    medialTilt: 0.18,
    cleftFillet: 0.0060,
    foldFillet: 0.016,
    trochHollow: 0.0125,
    hipFlareAdd: -0.005,
    complianceBoost: 0.90,
  },
  square: {
    id: 'square',
    label: 'Square / High-Hip',
    desc: 'Broad iliac shelf with straighter lateral contour & solid muscle tone',
    cheekX: 0.074,
    cheekY: -0.062,
    cheekZ: 0.056,
    mainRx: 0.088,
    mainRy: 0.098,
    mainRz: 0.092,
    padX: 0.075,
    padY: -0.090,
    padZ: 0.064,
    padRx: 0.082,
    padRy: 0.068,
    padRz: 0.084,
    shelfX: 0.098,
    shelfY: -0.004,
    shelfZ: 0.042,
    shelfRx: 0.078,
    shelfRy: 0.078,
    shelfRz: 0.072,
    obliqueRoll: 0.15,
    medialTilt: 0.18,
    cleftFillet: 0.0064,
    foldFillet: 0.019,
    trochHollow: 0.001,
    hipFlareAdd: 0.014,
    complianceBoost: 0.98,
  },
  plush: {
    id: 'plush',
    label: 'Plush / Voluminous',
    desc: 'Deep dramatic projection, rich medial kiss & soft lower fullness',
    cheekX: 0.076,
    cheekY: -0.068,
    cheekZ: 0.074,
    mainRx: 0.098,
    mainRy: 0.110,
    mainRz: 0.118,
    padX: 0.079,
    padY: -0.102,
    padZ: 0.088,
    padRx: 0.100,
    padRy: 0.082,
    padRz: 0.112,
    shelfX: 0.092,
    shelfY: -0.012,
    shelfZ: 0.052,
    shelfRx: 0.080,
    shelfRy: 0.078,
    shelfRz: 0.084,
    obliqueRoll: 0.24,
    medialTilt: 0.23,
    cleftFillet: 0.0046,
    foldFillet: 0.014,
    trochHollow: 0.003,
    hipFlareAdd: 0.020,
    complianceBoost: 1.24,
  },
};

export function resolveAnatomyConfig(options = {}) {
  const model = BODY_MODELS[options.modelId] || BODY_MODELS.aria;
  const shape = BOTTOM_SHAPES[options.bottomShapeId] || BOTTOM_SHAPES[model.defaultShape] || BOTTOM_SHAPES.round;
  const bottomScale = clamp(options.bottomScale ?? 1.0, 0.72, 1.38);
  return { model, shape, bottomScale };
}

/**
 * Evaluate one sculpted anatomical gluteal cheek (side = -1 Left, +1 Right).
 */
function evaluateSingleCheekSDF(x, y, z, side, model, shape, s) {
  const lx = x * side;
  const isMale = model.gender === 'male';
  const genderScale = isMale ? 0.92 : 1.0;
  const hipMul = (0.88 + 0.12 * (model.hipWidth / 0.168)) * genderScale;
  const rScale = Math.pow(s, 0.70) * hipMul;
  const zScale = (0.86 + 0.14 * s) * (isMale ? 0.93 : 1.0);
  const spreadMul = (0.94 + 0.06 * (model.hipWidth / 0.168)) * (0.95 + 0.05 * s);

  // 1. Main Gluteus Maximus belly (oblique roll + medial yaw)
  const dx0 = lx - shape.cheekX * spreadMul;
  const dy0 = y - shape.cheekY;
  const dz0 = z - shape.cheekZ * zScale;

  const cr = Math.cos(shape.obliqueRoll), sr = Math.sin(shape.obliqueRoll);
  const rx1 = dx0 * cr - dy0 * sr;
  const ry1 = dx0 * sr + dy0 * cr;

  const cyaw = Math.cos(shape.medialTilt), syaw = Math.sin(shape.medialTilt);
  const rx2 = rx1 * cyaw + dz0 * syaw;
  const rz2 = -rx1 * syaw + dz0 * cyaw;

  const taperLat = 1.0 - 0.10 * smoothstep(0.02, 0.09, rx2);
  const dMain = sdEllipsoid(
    rx2,
    ry1,
    rz2,
    shape.mainRx * rScale,
    shape.mainRy * (0.92 + 0.08 * s),
    shape.mainRz * rScale * taperLat
  );

  // 2. Gravity-Weighted Inferior Adipose Pad
  const dPad = sdEllipsoid(
    lx - shape.padX * spreadMul,
    y - shape.padY,
    z - shape.padZ * zScale,
    shape.padRx * rScale,
    shape.padRy * (0.90 + 0.10 * s),
    shape.padRz * rScale
  );

  // 3. Upper-Lateral Gluteus Medius Shelf
  const dShelf = sdEllipsoid(
    lx - shape.shelfX * spreadMul,
    y - shape.shelfY,
    z - shape.shelfZ * zScale,
    shape.shelfRx * rScale,
    shape.shelfRy,
    shape.shelfRz * (0.90 + 0.10 * s)
  );

  let dCheek = smin(dMain, dPad, 0.036);
  dCheek = smin(dCheek, dShelf, 0.038);

  // 4. Anatomical Medial Kiss Plane (cheeks kiss cleanly into crisp cleft)
  const cleftArch = 0.0005 + 0.0055 * smoothstep(-0.015, 0.055, y) + 0.004 * smoothstep(-0.125, -0.175, y);
  const medialPlane = cleftArch - lx;
  dCheek = smax(dCheek, medialPlane, 0.026);

  return dCheek;
}

/**
 * Evaluate the full-body analytical SDF at (x, yRaw, z).
 */
export function evaluateAnatomySDF(x, yRaw, z, cfg) {
  const { model, shape, bottomScale } = cfg;
  const y = yRaw / model.heightScale;
  const ax = Math.abs(x);
  const s = bottomScale;
  const isMale = model.gender === 'male';

  // -------------------------------------------------------------------------
  // A. PELVIS, WAIST, RIBCAGE & ANTERIOR/POSTERIOR TORSO (y in [-0.15, +0.49])
  // -------------------------------------------------------------------------
  const waistEnv = Math.exp(-Math.pow((y - 0.165) / 0.106, 2));
  const hipEnv = Math.exp(-Math.pow((y + 0.056) / 0.138, 2));
  const chestEnv = Math.exp(-Math.pow((y - 0.355) / 0.135, 2));

  const torsoRx =
    0.124 +
    (model.waistWidth - 0.124) * waistEnv +
    (model.hipWidth + shape.hipFlareAdd * s - 0.124) * hipEnv +
    (model.chestWidth - 0.124) * chestEnv;

  const torsoRz =
    (isMale ? 0.098 : 0.090) -
    (isMale ? 0.009 : 0.015) * waistEnv +
    0.014 * hipEnv +
    (isMale ? 0.022 : 0.012) * chestEnv;

  // Natural spinal S-curve: lumbar lordosis -> sacral tilt -> thoracic curve
  const spineZ =
    -model.lordosis * Math.exp(-Math.pow((y - 0.135) / 0.112, 2)) +
    0.017 * Math.exp(-Math.pow((y + 0.020) / 0.115, 2)) +
    0.015 * Math.exp(-Math.pow((y - 0.375) / 0.13, 2));

  const ty = clamp(y, -0.105, 0.445);
  let dBody = sdEllipsoid(x, y - ty, z - spineZ, torsoRx, 0.086, torsoRz);

  // Iliac crest / lateral hip transition
  const hipLatX = model.hipWidth * 0.60 + shape.hipFlareAdd * 0.45 * s;
  const dHip = sdEllipsoid(ax - hipLatX, y + 0.050, z - 0.002, 0.072, 0.098, 0.084);
  dBody = smin(dBody, dHip, 0.042);

  // Smooth anterior pubic/pelvic mound + clothed athletic male boxer-brief contour pouch
  if (y > -0.20 && y < 0.04 && z < 0.04) {
    const dPubis = sdEllipsoid(x, y + 0.092, z + (isMale ? 0.032 : 0.022), 0.068, 0.062, 0.068);
    dBody = smin(dBody, dPubis, 0.036);
    if (isMale) {
      // Tasteful rounded athletic boxer-brief / swimwear contour pouch (clothed stylized silhouette)
      const dPouch = sdEllipsoid(x, y + 0.114, z + 0.088, 0.044, 0.056, 0.052);
      dBody = smin(dBody, dPouch, 0.026);
    }
  }

  // Sacral shield & erector spinae (posterior back anatomy)
  if (y > -0.04 && y < 0.14 && z > 0.0) {
    const dSacrum = sdEllipsoid(x, y - 0.042, z - 0.030, 0.066, 0.068, 0.062);
    dBody = smin(dBody, dSacrum, 0.028);
  }
  if (y > 0.04 && y < 0.38 && z > 0.0) {
    const dErector = sdCapsule(
      ax, y, z,
      0.036, 0.075, spineZ + 0.052,
      0.044, 0.345, spineZ + 0.058,
      0.026, 0.032
    );
    dBody = smin(dBody, dErector, 0.026);
  }

  // Shoulder girdle, trapezius & deltoid caps
  if (y > 0.30 && y < 0.56) {
    const dShoulders = sdAnisoCapsule(
      ax, y, z,
      0.042, 0.455, 0.008,
      model.shoulderWidth, 0.440, 0.005,
      isMale ? 0.074 : 0.064,
      isMale ? 0.078 : 0.068,
      isMale ? 0.058 : 0.048,
      isMale ? 0.060 : 0.050
    );
    dBody = smin(dBody, dShoulders, 0.044);

    // Subtle trapezius neck-to-shoulder slope
    const dTrap = sdCapsule(
      ax, y, z,
      0.028, 0.505, 0.012,
      model.shoulderWidth * 0.78, 0.448, 0.010,
      isMale ? 0.044 : 0.034,
      isMale ? 0.048 : 0.038
    );
    dBody = smin(dBody, dTrap, 0.034);
  }

  // Sculpted Anterior Chest: Natural teardrop Bust (Women) OR Broad Pectorals (Men)
  if (y > 0.18 && y < 0.46 && z < 0.03) {
    if (!isMale) {
      const b = model.bustSize;
      // Smooth athletic upper-chest slope blending naturally into soft teardrop bust
      const dUpperChest = sdEllipsoid(
        ax - (0.058 + b * 0.14),
        y - 0.344,
        z + (0.044 + b * 0.16),
        b * 1.06,
        b * 1.04,
        b * 0.78
      );
      const dBreastDrop = sdEllipsoid(
        ax - (0.062 + b * 0.18),
        y - 0.308,
        z + (0.052 + b * 0.34),
        b * 1.04,
        b * 0.90,
        b * 0.86
      );
      let dBust = smin(dUpperChest, dBreastDrop, 0.038);
      // Keep clean gentle sternal separation between left & right breasts
      dBust = smax(dBust, 0.006 - ax, 0.020);
      dBody = smin(dBody, dBust, 0.036);
    } else {
      // Broad, flat, sculpted masculine pectoral plates (trapezoidal athletic slab, never round spheres!)
      const pd = model.pecDepth;
      const dPec = sdEllipsoid(
        ax - 0.074,
        y - 0.352,
        z + (0.052 + pd * 0.35),
        0.082,
        0.056,
        0.036 + pd * 0.25
      );
      // Flatten anterior pectoral plane decisively for crisp masculine chest geometry
      const pecPlane = -(z + 0.094 + pd * 0.32);
      const dPecFlat = smax(dPec, pecPlane, 0.028);
      const dPecSep = smax(dPecFlat, 0.008 - ax, 0.022);
      dBody = smin(dBody, dPecSep, 0.048);
    }
  }

  // -------------------------------------------------------------------------
  // B. FULL LEGS: QUADS, HAMSTRINGS, KNEES, CALVES, ANKLES & FEET
  // -------------------------------------------------------------------------
  if (y < 0.05) {
    const ts = model.thighScale;
    const hipLegX = 0.095 * (model.hipWidth / 0.168);

    // Smooth upper thigh with subtle anterior quad curve & natural posterior hamstring transition
    let dLeg = sdAnisoCapsule(
      ax, y, z,
      hipLegX, -0.110, 0.012,
      0.092, -0.445, -0.006,
      0.080 * ts, 0.086 * ts,
      0.052 * (0.94 + 0.06 * ts), 0.055 * (0.94 + 0.06 * ts)
    );

    // Subtle anterior quadriceps fullness (makes front thigh look genuinely human, not a straight tube!)
    if (y > -0.42 && y < -0.10 && z < 0.02) {
      const dQuad = sdEllipsoid(
        ax - (hipLegX * 0.98),
        y + 0.255,
        z + 0.028,
        0.058 * ts,
        0.135,
        0.054 * ts
      );
      dLeg = smin(dLeg, dQuad, 0.032);
    }

    if (y < -0.34) {
      const dKnee = sdEllipsoid(ax - 0.092, y + 0.452, z + 0.008, 0.047, 0.049, 0.050);
      const dCalfUpper = sdAnisoCapsule(
        ax, y, z,
        0.092, -0.460, 0.002,
        0.094, -0.595, 0.015,
        0.047, 0.049,
        0.051 * (0.95 + 0.05 * ts), 0.055 * (0.95 + 0.05 * ts)
      );
      dLeg = smin(dLeg, dKnee, 0.022);
      dLeg = smin(dLeg, dCalfUpper, 0.024);
    }

    if (y < -0.52) {
      const dCalfLower = sdAnisoCapsule(
        ax, y, z,
        0.094, -0.595, 0.015,
        0.094, -0.815, 0.006,
        0.049 * (0.95 + 0.05 * ts), 0.053 * (0.95 + 0.05 * ts),
        0.031, 0.034
      );
      const dFoot = sdAnisoCapsule(
        ax, y, z,
        0.094, -0.842, 0.018,
        0.102, -0.854, -0.118,
        0.032, 0.034,
        0.038, 0.022
      );
      const dFootFlat = smax(dFoot, -0.876 - y, 0.008);
      dLeg = smin(dLeg, dCalfLower, 0.026);
      dLeg = smin(dLeg, dFootFlat, 0.022);
    }

    dBody = smin(dBody, dLeg, 0.030);
  }

  // -------------------------------------------------------------------------
  // C. SCULPTED BILATERAL GLUTEAL ANATOMY
  // -------------------------------------------------------------------------
  if (y > -0.28 && y < 0.14 && z > -0.08) {
    const dCheekL = evaluateSingleCheekSDF(x, y, z, -1, model, shape, s);
    const dCheekR = evaluateSingleCheekSDF(x, y, z, 1, model, shape, s);

    const inCleftCore = smoothstep(-0.175, -0.115, y) * smoothstep(0.035, -0.020, y) * smoothstep(0.03, 0.11, z);
    const kCleft = shape.cleftFillet + (1.0 - inCleftCore) * 0.014;
    const dGlutes = smin(dCheekL, dCheekR, kCleft);

    const underFoldZone =
      smoothstep(-0.085, -0.135, y) *
      smoothstep(-0.220, -0.165, y) *
      smoothstep(0.018, 0.055, ax) *
      smoothstep(0.160, 0.105, ax) *
      smoothstep(0.020, 0.085, z);

    const kBodyBlend = 0.034 - (0.034 - shape.foldFillet) * underFoldZone;
    dBody = smin(dBody, dGlutes, kBodyBlend);
  }

  // -------------------------------------------------------------------------
  // D. GRACEFUL NATURAL ARMS & SCULPTED MANNEQUIN HANDS (Palm + Tapered Fingers + Thumb)
  // -------------------------------------------------------------------------
  if (y > -0.24 && y < 0.56 && ax > 0.12) {
    const as = model.armScale;
    const shX = model.shoulderWidth;
    // Poised relaxed stance with clear breathing room outside even the curviest hips
    const elX = Math.max(shX + 0.052, model.hipWidth + 0.068);
    const wrX = elX + 0.024;
    const elY = 0.215, elZ = 0.018;
    const wrY = -0.008, wrZ = -0.018;

    // Deltoid shoulder cap blending cleanly into upper arm
    const dDelt = sdEllipsoid(ax - shX, y - 0.422, z - 0.004, 0.045 * as, 0.056 * as, 0.048 * as);
    const dUpperArm = sdCapsule(ax, y, z, shX, 0.425, 0.004, elX, elY, elZ, 0.041 * as, 0.033 * as);
    const dForearm = sdCapsule(ax, y, z, elX, elY, elZ, wrX, wrY, wrZ, 0.034 * as, 0.023 * as);

    // Sculpted palm (slender oval angled inward toward body) + gracefully tapered fingers + thumb!
    const hX = wrX + 0.004;
    const dPalm = sdAnisoCapsule(
      ax, y, z,
      wrX, wrY, wrZ,
      hX - 0.004, wrY - 0.064, wrZ - 0.012,
      0.016 * as, 0.024 * as,
      0.014 * as, 0.032 * as
    );
    const dFingers = sdAnisoCapsule(
      ax, y, z,
      hX - 0.004, wrY - 0.062, wrZ - 0.012,
      hX - 0.018, wrY - 0.132, wrZ - 0.018,
      0.013 * as, 0.030 * as,
      0.008 * as, 0.018 * as
    );
    const dThumb = sdCapsule(
      ax, y, z,
      wrX - 0.004, wrY - 0.020, wrZ - 0.018,
      wrX - 0.018, wrY - 0.068, wrZ - 0.046,
      0.010 * as, 0.0075 * as
    );

    let dHand = smin(dPalm, dFingers, 0.012);
    dHand = smin(dHand, dThumb, 0.010);

    let dArm = smin(dDelt, dUpperArm, 0.026);
    dArm = smin(dArm, dForearm, 0.018);
    dArm = smin(dArm, dHand, 0.013);
    dBody = smin(dBody, dArm, 0.028);
  }

  // -------------------------------------------------------------------------
  // E. NECK & SCULPTED ART-MANNEQUIN HEAD (Brow, Nose Bridge, Cheekbones, Chin, Ears)
  // -------------------------------------------------------------------------
  if (y > 0.38) {
    const neckR = isMale ? 0.056 : 0.046;
    const dNeck = sdCapsule(x, y, z, 0, 0.465, 0.004, 0, 0.588, -0.010, neckR, neckR * 0.88);
    const dCranium = sdEllipsoid(x, y - 0.704, z + 0.006, isMale ? 0.078 : 0.074, 0.096, 0.093);
    const dJaw = sdEllipsoid(x, y - 0.642, z + 0.030, isMale ? 0.055 : 0.048, 0.056, 0.062);
    const dChin = sdEllipsoid(x, y - 0.602, z + 0.066, isMale ? 0.023 : 0.018, 0.020, 0.022);
    const dNose = sdCapsule(x, y, z, 0, 0.688, -0.088, 0, 0.648, -0.106, 0.011, 0.009);
    const dEar = sdEllipsoid(ax - (isMale ? 0.076 : 0.072), y - 0.674, z + 0.002, 0.010, 0.024, 0.014);

    let dHead = smin(dCranium, dJaw, 0.026);
    dHead = smin(dHead, dChin, 0.018);
    dHead = smin(dHead, dNose, 0.010);
    dHead = smin(dHead, dEar, 0.008);

    // Subtle sculpted eye-socket / brow depression on front face (-Z)
    if (z < -0.05 && y > 0.65 && y < 0.73) {
      const dEye = Math.hypot((ax - 0.028) / 0.018, (y - 0.682) / 0.012);
      dHead += 0.006 * Math.exp(-dEye * dEye) * smoothstep(-0.06, -0.09, z);
    }

    dBody = smin(dBody, dNeck, 0.028);
    dBody = smin(dBody, dHead, 0.018);
  }

  // -------------------------------------------------------------------------
  // F. FINE ANATOMICAL SURFACE MICRO-SCULPTING (Front & Back!)
  // -------------------------------------------------------------------------

  // 1. Crisp narrow intergluteal cleft accent
  if (z > 0.02 && y > -0.185 && y < 0.032) {
    const cleftV = smoothstep(-0.180, -0.125, y) * smoothstep(0.030, -0.015, y);
    const cleftZ = smoothstep(0.035, 0.115, z);
    dBody += 0.011 * Math.exp(-Math.pow(ax / 0.0115, 2)) * cleftV * cleftZ;
  }

  // 2. Back spinal furrow
  if (z > 0.0 && y > 0.04 && y < 0.44) {
    const spineEnv = smoothstep(0.045, 0.11, y) * smoothstep(0.44, 0.33, y) * smoothstep(0.015, 0.075, z);
    dBody += 0.0095 * Math.exp(-Math.pow(ax / 0.021, 2)) * spineEnv;
  }

  // 3. Dimples of Venus
  if (z > 0.02 && y > 0.015 && y < 0.125) {
    const dxDim = ax - 0.045;
    const dyDim = y - 0.066;
    dBody += 0.0062 * Math.exp(-(dxDim * dxDim + dyDim * dyDim) / (0.015 * 0.015)) * smoothstep(0.030, 0.080, z);
  }

  // 4. Lateral Trochanteric sculpting
  if (shape.trochHollow > 0.0005 && y > -0.12 && y < 0.05 && ax > 0.11) {
    const dyTroch = (y + 0.042) / 0.046;
    const dzTroch = (z - 0.018) / 0.058;
    dBody += shape.trochHollow * Math.exp(-(dyTroch * dyTroch + dzTroch * dzTroch)) * smoothstep(0.115, 0.155, ax);
  }

  // 5. Crisp Infragluteal Smile Fold accent
  if (z > 0.04 && y < -0.115 && y > -0.215) {
    const foldBase = shape.padY - shape.padRy * (0.82 + 0.06 * s);
    const foldY = foldBase + 0.024 * Math.pow(Math.max(0, ax - 0.036) / 0.105, 1.8);
    const dyFold = (y - foldY) / 0.0125;
    const latEnv = smoothstep(0.014, 0.040, ax) * smoothstep(0.140, 0.088, ax);
    dBody += 0.0068 * Math.exp(-dyFold * dyFold) * latEnv * smoothstep(0.050, 0.105, z);
  }

  // 6. Front Torso Anatomy: Navel, Linea Alba, Clavicle Hollow & Inguinal V-Line!
  if (z < -0.02) {
    // Navel (belly button dimple)
    if (y > 0.04 && y < 0.14 && ax < 0.04) {
      const rNav = Math.hypot(x / 0.010, (y - 0.088) / 0.012);
      dBody += 0.0055 * Math.exp(-rNav * rNav) * smoothstep(-0.05, -0.09, z);
    }
    // Subtle midline linea alba (stronger on toned male abdomen)
    if (y > 0.04 && y < 0.28 && ax < 0.04) {
      const abLine = Math.exp(-Math.pow(ax / 0.012, 2)) * smoothstep(0.05, 0.11, y) * smoothstep(0.28, 0.22, y);
      dBody += (isMale ? 0.0055 : 0.0032) * abLine * smoothstep(-0.05, -0.09, z);
    }
    // Male subtle rectus abdominis outer semilunaris lines
    if (isMale && y > 0.04 && y < 0.27 && ax > 0.03 && ax < 0.10) {
      const semi = Math.exp(-Math.pow((ax - 0.062) / 0.014, 2)) * smoothstep(0.05, 0.11, y) * smoothstep(0.27, 0.21, y);
      dBody += 0.0042 * semi * smoothstep(-0.05, -0.095, z);
    }
    // Clavicle suprasternal notch & collarbone accent
    if (y > 0.40 && y < 0.50 && ax < 0.14) {
      const notch = Math.exp(-(x * x) / (0.022 * 0.022) - Math.pow((y - 0.455) / 0.016, 2));
      dBody += 0.0055 * notch * smoothstep(-0.03, -0.075, z);
    }
    // Subtle inguinal V-line (natural crease from hip bone toward lower pelvis)
    if (y > -0.14 && y < 0.03 && ax > 0.02 && ax < 0.14) {
      const vLineY = -0.118 + 0.92 * ax;
      const dv = (y - vLineY) / 0.014;
      dBody += (isMale ? 0.0045 : 0.0032) * Math.exp(-dv * dv) * smoothstep(0.025, 0.055, ax) * smoothstep(0.135, 0.095, ax) * smoothstep(-0.04, -0.085, z);
    }
  }

  return dBody * model.heightScale;
}

function evaluateGradient(x, y, z, cfg, out) {
  const e = 0.0013;
  const gx = evaluateAnatomySDF(x + e, y, z, cfg) - evaluateAnatomySDF(x - e, y, z, cfg);
  const gy = evaluateAnatomySDF(x, y + e, z, cfg) - evaluateAnatomySDF(x, y - e, z, cfg);
  const gz = evaluateAnatomySDF(x, y, z + e, cfg) - evaluateAnatomySDF(x, y, z - e, cfg);
  const len = Math.hypot(gx, gy, gz) || 1;
  out[0] = gx / len;
  out[1] = gy / len;
  out[2] = gz / len;
  return len / (2 * e);
}

function buildAdaptiveAxis(min, max, focusMin, focusMax, totalSamples, focusRatio = 0.60) {
  const nFocus = Math.max(12, Math.round((totalSamples - 1) * focusRatio));
  const rem = (totalSamples - 1) - nFocus;
  const spanLow = Math.max(0.001, focusMin - min);
  const spanHigh = Math.max(0.001, max - focusMax);
  const nLow = Math.max(4, Math.round(rem * (spanLow / (spanLow + spanHigh))));
  const nHigh = Math.max(4, rem - nLow);

  const coords = new Float32Array(nLow + nFocus + nHigh + 1);
  let ptr = 0;

  for (let i = 0; i < nLow; i++) coords[ptr++] = min + (spanLow * i) / nLow;
  for (let i = 0; i < nFocus; i++) coords[ptr++] = focusMin + ((focusMax - focusMin) * i) / nFocus;
  for (let i = 0; i <= nHigh; i++) coords[ptr++] = focusMax + (spanHigh * i) / nHigh;
  return coords;
}

/**
 * Generate the full-body anatomical mesh via adaptive Dual Surface Nets
 * with balanced high resolution across BOTH front & back + smooth arms/hands!
 */
export function buildAnatomyMesh(options = {}) {
  const cfg = resolveAnatomyConfig(options);
  const { model, shape, bottomScale } = cfg;
  const hs = model.heightScale;

  // Balanced high-res adaptive grid:
  //  - X covers arms & hands smoothly up to ±0.32m while keeping extra density across hips & cleft
  //  - Z covers BOTH anterior chest/face/abdomen (-0.15) AND posterior glutes (+0.23) cleanly!
  const xs = buildAdaptiveAxis(-0.33, 0.33, -0.21, 0.21, options.nx || 76, 0.68);
  const ys = buildAdaptiveAxis(-0.92 * hs, 0.85 * hs, -0.23 * hs, 0.14 * hs, options.ny || 128, 0.42);
  const zs = buildAdaptiveAxis(-0.20, 0.26, -0.15, 0.23, options.nz || 56, 0.86);

  const nx = xs.length;
  const ny = ys.length;
  const nz = zs.length;

  const strideY = nx;
  const strideZ = nx * ny;
  const field = new Float32Array(nx * ny * nz);

  for (let k = 0; k < nz; k++) {
    const z = zs[k];
    const zOff = k * strideZ;
    for (let j = 0; j < ny; j++) {
      const y = ys[j];
      const yOff = zOff + j * strideY;
      for (let i = 0; i < nx; i++) {
        field[yOff + i] = evaluateAnatomySDF(xs[i], y, z, cfg);
      }
    }
  }

  const CUBE_EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const CORNER_OFF = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];

  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1));
  cellVert.fill(-1);
  const cStrideY = nx - 1;
  const cStrideZ = (nx - 1) * (ny - 1);

  const verts = [];
  const corners = new Float32Array(8);

  for (let k = 0; k < nz - 1; k++) {
    const z0 = zs[k], dz = zs[k + 1] - z0;
    for (let j = 0; j < ny - 1; j++) {
      const y0 = ys[j], dy = ys[j + 1] - y0;
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [ox, oy, oz] = CORNER_OFF[c];
          const val = field[(k + oz) * strideZ + (j + oy) * strideY + (i + ox)];
          corners[c] = val;
          if (val < 0) mask |= (1 << c);
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0, sy = 0, sz = 0, count = 0;
        for (let e = 0; e < 12; e++) {
          const a = CUBE_EDGES[e][0];
          const b = CUBE_EDGES[e][1];
          const va = corners[a];
          const vb = corners[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = va / (va - vb);
          const ca = CORNER_OFF[a];
          const cb = CORNER_OFF[b];
          sx += ca[0] + (cb[0] - ca[0]) * t;
          sy += ca[1] + (cb[1] - ca[1]) * t;
          sz += ca[2] + (cb[2] - ca[2]) * t;
          count++;
        }

        const inv = 1 / count;
        const x0 = xs[i], dx = xs[i + 1] - x0;
        const vIdx = verts.length / 3;
        verts.push(x0 + sx * inv * dx, y0 + sy * inv * dy, z0 + sz * inv * dz);
        cellVert[k * cStrideZ + j * cStrideY + i] = vIdx;
      }
    }
  }

  const indices = [];
  const gradTmp = [0, 0, 0];

  function pushOrientedTri(a, b, c) {
    const ax = verts[a * 3], ay = verts[a * 3 + 1], az = verts[a * 3 + 2];
    const bx = verts[b * 3], by = verts[b * 3 + 1], bz = verts[b * 3 + 2];
    const cx = verts[c * 3], cy = verts[c * 3 + 1], cz = verts[c * 3 + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const fnx = aby * acz - abz * acy;
    const fny = abz * acx - abx * acz;
    const fnz = abx * acy - aby * acx;

    evaluateGradient((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3, cfg, gradTmp);
    if (fnx * gradTmp[0] + fny * gradTmp[1] + fnz * gradTmp[2] >= 0) {
      indices.push(a, b, c);
    } else {
      indices.push(a, c, b);
    }
  }

  function pushQuad(v0, v1, v2, v3) {
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
    const d02 =
      Math.pow(verts[v0 * 3] - verts[v2 * 3], 2) +
      Math.pow(verts[v0 * 3 + 1] - verts[v2 * 3 + 1], 2) +
      Math.pow(verts[v0 * 3 + 2] - verts[v2 * 3 + 2], 2);
    const d13 =
      Math.pow(verts[v1 * 3] - verts[v3 * 3], 2) +
      Math.pow(verts[v1 * 3 + 1] - verts[v3 * 3 + 1], 2) +
      Math.pow(verts[v1 * 3 + 2] - verts[v3 * 3 + 2], 2);

    if (d02 <= d13) {
      pushOrientedTri(v0, v1, v2);
      pushOrientedTri(v0, v2, v3);
    } else {
      pushOrientedTri(v0, v1, v3);
      pushOrientedTri(v1, v2, v3);
    }
  }

  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const sBase = field[k * strideZ + j * strideY + i] < 0;

        if (i < nx - 1 && (field[k * strideZ + j * strideY + (i + 1)] < 0) !== sBase) {
          pushQuad(
            cellVert[(k - 1) * cStrideZ + (j - 1) * cStrideY + i],
            cellVert[(k - 1) * cStrideZ + j * cStrideY + i],
            cellVert[k * cStrideZ + j * cStrideY + i],
            cellVert[k * cStrideZ + (j - 1) * cStrideY + i]
          );
        }
        if (j < ny - 1 && (field[k * strideZ + (j + 1) * strideY + i] < 0) !== sBase) {
          pushQuad(
            cellVert[(k - 1) * cStrideZ + j * cStrideY + (i - 1)],
            cellVert[(k - 1) * cStrideZ + j * cStrideY + i],
            cellVert[k * cStrideZ + j * cStrideY + i],
            cellVert[k * cStrideZ + j * cStrideY + (i - 1)]
          );
        }
        if (k < nz - 1 && (field[(k + 1) * strideZ + j * strideY + i] < 0) !== sBase) {
          pushQuad(
            cellVert[k * cStrideZ + (j - 1) * cStrideY + (i - 1)],
            cellVert[k * cStrideZ + (j - 1) * cStrideY + i],
            cellVert[k * cStrideZ + j * cStrideY + i],
            cellVert[k * cStrideZ + j * cStrideY + (i - 1)]
          );
        }
      }
    }
  }

  const vCount = verts.length / 3;
  const positions = new Float32Array(verts);
  const idxArray = vCount > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);

  // Crease-preserving Taubin smoothing + 3-step exact Newton projection
  const accum = new Float32Array(vCount * 3);
  const degree = new Uint16Array(vCount);

  function taubinStep(weight) {
    accum.fill(0);
    degree.fill(0);
    for (let t = 0; t < idxArray.length; t += 3) {
      const a = idxArray[t], b = idxArray[t + 1], c = idxArray[t + 2];
      const edges = [[a, b], [b, c], [c, a]];
      for (let e = 0; e < 3; e++) {
        const u = edges[e][0], v = edges[e][1];
        accum[u * 3] += positions[v * 3];
        accum[u * 3 + 1] += positions[v * 3 + 1];
        accum[u * 3 + 2] += positions[v * 3 + 2];
        degree[u]++;
        accum[v * 3] += positions[u * 3];
        accum[v * 3 + 1] += positions[u * 3 + 1];
        accum[v * 3 + 2] += positions[u * 3 + 2];
        degree[v]++;
      }
    }
    for (let i = 0; i < vCount; i++) {
      if (degree[i] === 0) continue;
      const inv = 1 / degree[i];
      const i3 = i * 3;
      positions[i3] += (accum[i3] * inv - positions[i3]) * weight;
      positions[i3 + 1] += (accum[i3 + 1] * inv - positions[i3 + 1]) * weight;
      positions[i3 + 2] += (accum[i3 + 2] * inv - positions[i3 + 2]) * weight;
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    taubinStep(0.38);
    taubinStep(-0.36);

    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      let px = positions[i3], py = positions[i3 + 1], pz = positions[i3 + 2];
      for (let it = 0; it < 3; it++) {
        const fVal = evaluateAnatomySDF(px, py, pz, cfg);
        if (Math.abs(fVal) < 1e-5) break;
        const gradLen = evaluateGradient(px, py, pz, cfg, gradTmp);
        const step = clamp(fVal / Math.max(0.45, gradLen), -0.010, 0.010);
        px -= gradTmp[0] * step;
        py -= gradTmp[1] * step;
        pz -= gradTmp[2] * step;
      }
      positions[i3] = px;
      positions[i3 + 1] = py;
      positions[i3 + 2] = pz;
    }
  }

  // Analytical normals, true 3D SDF Ambient Occlusion, tangents, compliance & UVs
  const normals = new Float32Array(vCount * 3);
  const ao = new Float32Array(vCount);
  const tangentsU = new Float32Array(vCount * 3);
  const tangentsV = new Float32Array(vCount * 3);
  const compliance = new Float32Array(vCount);
  const leftWeight = new Float32Array(vCount);
  const rightWeight = new Float32Array(vCount);
  const frontPouchWeight = new Float32Array(vCount);
  const bustLeftWeight = new Float32Array(vCount);
  const bustRightWeight = new Float32Array(vCount);
  const gridUV = new Float32Array(vCount * 2);
  const gridMask = new Float32Array(vCount);
  const isMale = model.gender === 'male';
  const bSize = model.bustSize || 0.058;
  const bustCX = 0.062 + bSize * 0.18;
  const bustCY = 0.316 * hs;
  const bustCZ = -(0.056 + bSize * 0.36);

  const lobeCenterX = shape.cheekX * (0.94 + 0.06 * (model.hipWidth / 0.168));
  const lobeCenterY = (0.45 * shape.cheekY + 0.55 * shape.padY) * hs;
  const lobeCenterZ = (0.45 * shape.cheekZ + 0.55 * shape.padZ) * (0.86 + 0.14 * bottomScale) + 0.025;

  // Precise arm-exclusion boundary: midway in the clear air gap between outer hip and inner hand
  const elXRef = Math.max(model.shoulderWidth + 0.052, model.hipWidth + 0.068);
  const handInnerEst = elXRef + 0.024 - 0.024;
  const hipOuterEst = model.hipWidth + Math.max(0, shape.hipFlareAdd) * bottomScale + 0.024;
  const armExcludeX = 0.5 * (hipOuterEst + handInnerEst);

  const AO_STEPS = [0.008, 0.018, 0.036, 0.068];

  // Measure actual max hip half-width of the pelvis (excluding arms) so 360° underwear fits with 0 gaps!
  let actualPelvisHalfW = model.hipWidth;

  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    const x = positions[i3];
    const y = positions[i3 + 1];
    const z = positions[i3 + 2];
    const yNorm = y / hs;
    const ax = Math.abs(x);

    if (yNorm > -0.14 && yNorm < 0.08 && ax < armExcludeX && ax > actualPelvisHalfW) {
      actualPelvisHalfW = ax;
    }

    evaluateGradient(x, y, z, cfg, gradTmp);
    const nx = gradTmp[0], ny = gradTmp[1], nz = gradTmp[2];
    normals[i3] = nx;
    normals[i3 + 1] = ny;
    normals[i3 + 2] = nz;

    let occ = 0;
    let weight = 0.55;
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const h = AO_STEPS[sIdx];
      const dSample = evaluateAnatomySDF(x + nx * h, y + ny * h, z + nz * h, cfg);
      occ += clamp((h - dSample) / h, 0, 1) * weight;
      weight *= 0.55;
    }
    ao[i] = clamp(1.0 - occ * 1.15, 0.24, 1.0);

    let tux = nz, tuy = 0, tuz = -nx;
    let tLen = Math.hypot(tux, tuy, tuz);
    if (tLen < 1e-4) { tux = 1; tuy = 0; tuz = 0; tLen = 1; }
    tux /= tLen; tuy /= tLen; tuz /= tLen;
    const tvx = ny * tuz - nz * tuy;
    const tvy = nz * tux - nx * tuz;
    const tvz = nx * tuy - ny * tux;
    tangentsU[i3] = tux; tangentsU[i3 + 1] = tuy; tangentsU[i3 + 2] = tuz;
    tangentsV[i3] = tvx; tangentsV[i3 + 1] = tvy; tangentsV[i3 + 2] = tvz;

    // Exclude hands/wrists cleanly from glute physics & underwear shell!
    const notArm = smoothstep(armExcludeX + 0.020, armExcludeX - 0.012, ax);

    const zPost = smoothstep(-0.020, 0.075, z);
    const yCore = smoothstep(-0.260, -0.135, yNorm) * smoothstep(0.105, -0.005, yNorm);
    const radScale = 0.88 + 0.16 * bottomScale;
    const dLobeL = Math.hypot(
      (x + lobeCenterX) / (0.128 * radScale),
      (y - lobeCenterY) / (0.126 * radScale * hs),
      (z - lobeCenterZ) / (0.145 * radScale)
    );
    const dLobeR = Math.hypot(
      (x - lobeCenterX) / (0.128 * radScale),
      (y - lobeCenterY) / (0.126 * radScale * hs),
      (z - lobeCenterZ) / (0.145 * radScale)
    );
    const gluteFocus = Math.max(Math.exp(-dLobeL * dLobeL * 1.15), Math.exp(-dLobeR * dLobeR * 1.15));

    const thighY = smoothstep(-0.295, -0.195, yNorm) * smoothstep(-0.10, -0.17, yNorm);
    const thighComp = 0.22 * thighY * smoothstep(-0.02, 0.055, z);
    const sacrumPin = 1.0 - 0.65 * Math.exp(-Math.pow(x / 0.028, 2)) * smoothstep(-0.02, 0.065, yNorm);

    const cVal = clamp(
      (1.18 * shape.complianceBoost * gluteFocus * zPost * yCore + thighComp) * sacrumPin * notArm,
      0,
      1
    );
    compliance[i] = cVal;

    const rightSig = smoothstep(-0.018, 0.018, x);
    leftWeight[i] = 1.0 - rightSig;
    rightWeight[i] = rightSig;

    // Dedicated anterior athletic pouch soft-body weight for male models (bounces on dance/hop/slap!)
    let pVal = 0;
    if (isMale && z < -0.030 && yNorm > -0.215 && yNorm < -0.020 && ax < 0.088) {
      const zFront = smoothstep(-0.032, -0.082, z);
      const dPouch = Math.hypot(x / 0.058, (yNorm + 0.114) / 0.074, (z + 0.105) / 0.070);
      pVal = clamp(Math.exp(-dPouch * dPouch * 1.12) * zFront * notArm, 0, 1);
    }
    frontPouchWeight[i] = pVal;

    // Dedicated bilateral anterior bust soft-body weights for female models (bounces on dance/hop/walk/shake!)
    let bLVal = 0;
    let bRVal = 0;
    if (!isMale && z < -0.030 && yNorm > 0.220 && yNorm < 0.435 && ax < model.chestWidth + 0.025) {
      const zAnt = smoothstep(-0.036, -0.090, z);
      const yBustEnv = smoothstep(0.225, 0.275, yNorm) * smoothstep(0.430, 0.375, yNorm);
      const rB = Math.max(0.052, bSize * 1.18);
      const dBL = Math.hypot((x + bustCX) / rB, (y - bustCY) / (rB * 1.05 * hs), (z - bustCZ) / (rB * 1.15));
      const dBR = Math.hypot((x - bustCX) / rB, (y - bustCY) / (rB * 1.05 * hs), (z - bustCZ) / (rB * 1.15));
      const sternumMask = smoothstep(0.004, 0.022, ax);
      const sizeBoost = clamp(0.88 + (bSize - 0.050) * 14.0, 0.84, 1.18);
      bLVal = clamp(Math.exp(-dBL * dBL * 1.18) * zAnt * yBustEnv * sternumMask * sizeBoost * notArm, 0, 1);
      bRVal = clamp(Math.exp(-dBR * dBR * 1.18) * zAnt * yBustEnv * sternumMask * sizeBoost * notArm, 0, 1);
      if (x > 0) bLVal *= 0.08;
      else bRVal *= 0.08;
    }
    bustLeftWeight[i] = bLVal;
    bustRightWeight[i] = bRVal;

    const uSpan = 0.44 * (0.9 + 0.1 * (model.hipWidth / 0.168));
    const u = clamp(0.5 + x / uSpan, 0, 1);
    const v = clamp((yNorm + 0.27) / 0.42, 0, 1);
    gridUV[i * 2] = u;
    gridUV[i * 2 + 1] = v;

    const facingPost = smoothstep(-0.14, 0.36, nz) * smoothstep(-0.015, 0.060, z);
    const inBox = smoothstep(-0.275, -0.205, yNorm) * smoothstep(0.155, 0.080, yNorm);
    gridMask[i] = clamp(facingPost * inBox * notArm, 0, 1);
  }

  let minY = Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    if (positions[i] < minY) minY = positions[i];
  }

  return {
    restPositions: positions,
    restNormals: normals,
    ao,
    tangentsU,
    tangentsV,
    compliance,
    leftWeight,
    rightWeight,
    frontPouchWeight,
    pouchCenter: [0, -0.114 * hs, -0.095],
    bustLeftWeight,
    bustRightWeight,
    bustCenters: {
      left: [-bustCX, bustCY, bustCZ],
      right: [bustCX, bustCY, bustCZ],
    },
    gridUV,
    gridMask,
    indices: idxArray,
    floorY: minY,
    heightScale: hs,
    armExcludeX,
    pelvisHalfWidth: actualPelvisHalfW,
    model,
    shape,
    bottomScale,
    lobeCenters: {
      left: [-lobeCenterX, lobeCenterY, lobeCenterZ],
      right: [lobeCenterX, lobeCenterY, lobeCenterZ],
    },
  };
}
