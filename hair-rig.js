import * as THREE from 'three';

/**
 * Procedural 3D Sculpted Hair & Subtle Facial Styling Rig (5 Model-Specific Styles)
 *
 * Aligns cleanly to the exact cranium & face coordinates of anatomy-mesh.js:
 *   Cranium center (unscaled): (0, 0.702, -0.006), radii ~(0.074..0.078, 0.098, 0.094)
 *   Face faces -Z, back of head faces +Z, all coordinates scaled by model.heightScale.
 *
 * Styles:
 *   - Aria:   Sleek Espresso-Chestnut High Ponytail + face-framing locks (with live sway!)
 *   - Sienna: Lush Warm Auburn-Espresso Voluminous Wavy Cascade over back & shoulders
 *   - Noa:    Chic Jet-Black / Plum-Sheen Layered Parisian Club Bob
 *   - Marco:  Sharp Dark-Espresso Textured Athletic Undercut / Swept Quiff
 *   - Leo:    Warm Chestnut-Blonde Tousled Wavy Club Crop
 */

function createHairStrandTexture(baseHex, highlightHex) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Rich root-to-tip tonal gradient along V (y axis)
  const base = new THREE.Color(baseHex);
  const hi = new THREE.Color(highlightHex);
  const root = base.clone().multiplyScalar(0.58);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, `#${root.getHexString()}`);
  grad.addColorStop(0.32, `#${base.getHexString()}`);
  grad.addColorStop(0.68, `#${hi.getHexString()}`);
  grad.addColorStop(1.0, `#${base.clone().multiplyScalar(0.82).getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Fine vertical anisotropic hair fiber streaks
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 340; i++) {
    const x = rand() * w;
    const width = 0.6 + rand() * 1.9;
    const bright = rand() > 0.45;
    ctx.fillStyle = bright
      ? `rgba(255, 240, 225, ${(0.05 + rand() * 0.13).toFixed(3)})`
      : `rgba(10, 6, 8, ${(0.08 + rand() * 0.18).toFixed(3)})`;
    ctx.fillRect(x, 0, width, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

/**
 * Build a smooth tapered ribbon/strand lock along a 3D CatmullRomCurve3.
 * Cross-section is an elliptical ribbon (wider tangentially, flatter radially)
 * that tapers gracefully to a soft point at the tip!
 */
function buildTaperedLockGeometry(points, radiusStart, radiusMid, radiusEnd, flatRatio = 0.56, tubularSegs = 22, radialSegs = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const positions = [];
  const uvs = [];
  const indices = [];
  const pt = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    curve.getPointAt(u, pt);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    // Smooth root -> lush mid-body -> tapered tip profile
    let r;
    if (u < 0.35) {
      const k = u / 0.35;
      r = radiusStart + (radiusMid - radiusStart) * (k * k * (3 - 2 * k));
    } else {
      const k = (u - 0.35) / 0.65;
      r = radiusMid + (radiusEnd - radiusMid) * Math.pow(k, 1.35);
    }
    const rA = Math.max(0.0012, r);
    const rB = Math.max(0.0009, r * flatRatio);

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const vx = pt.x + (N.x * cosT * rA + B.x * sinT * rB);
      const vy = pt.y + (N.y * cosT * rA + B.y * sinT * rB);
      const vz = pt.z + (N.z * cosT * rA + B.z * sinT * rB);
      positions.push(vx, vy, vz);
      uvs.push(v, u);
    }
  }

  const rowStride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * rowStride + j;
      const b = (i + 1) * rowStride + j;
      const c = (i + 1) * rowStride + (j + 1);
      const d = i * rowStride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a close-fitting sculpted cranial hair cap that follows the exact
 * hairline contour (high over forehead, arching around ears, hugging the nape)
 * so no bald scalp peeks through from any angle!
 */
function buildSculptedHairCap(rx, ry, rz, hairlinePreset = 'female') {
  const geo = new THREE.SphereGeometry(1, 36, 26);
  const pos = geo.attributes.position;
  const keepIndices = [];
  const idx = geo.index;

  const v = new THREE.Vector3();
  const isKept = new Uint8Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Sphere unit coords: x = L/R, y = Up/Down, z = +Back / -Front
    const ax = Math.abs(v.x);
    const z = v.z; // +1 = back of head, -1 = front face

    // Compute natural hairline threshold in unit-sphere Y:
    // Front forehead hairline sits high (~ +0.34), temples dip around ears (~ +0.02),
    // nape in back sweeps lower (~ -0.58 for women, -0.52 for men).
    const backBlend = THREE.MathUtils.smoothstep(z, -0.45, 0.45);
    const earNotch = Math.exp(-Math.pow((z + 0.02) / 0.28, 2)) * THREE.MathUtils.smoothstep(ax, 0.55, 0.92);

    let minY;
    if (hairlinePreset === 'maleShort') {
      minY = THREE.MathUtils.lerp(0.36, -0.46, backBlend) + earNotch * 0.14;
      // Subtle widow's peak / temple contour
      minY += Math.exp(-Math.pow(ax / 0.42, 2)) * (1 - backBlend) * 0.04;
    } else if (hairlinePreset === 'maleWavy') {
      minY = THREE.MathUtils.lerp(0.28, -0.56, backBlend) + earNotch * 0.08;
    } else {
      minY = THREE.MathUtils.lerp(0.30, -0.60, backBlend) + earNotch * 0.10;
    }

    // Add gentle natural hair volume puff on crown & back
    const crownPuff = 1.0 + 0.085 * THREE.MathUtils.smoothstep(v.y, -0.1, 0.9) + 0.04 * backBlend;
    const xOut = v.x * rx * crownPuff;
    const yOut = v.y * ry * (v.y > 0 ? 1.08 : 1.01);
    const zOut = v.z * rz * (z > 0 ? 1.07 : 1.02);

    pos.setXYZ(i, xOut, yOut, zOut);
    if (v.y >= minY) {
      isKept[i] = 1;
    }
  }

  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    if (isKept[a] && isKept[b] && isKept[c]) {
      keepIndices.push(a, b, c);
    }
  }

  geo.setIndex(keepIndices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Add subtle, tasteful stylized brows, lashes & lip tint on the -Z front face
 * so front & 3/4 views read as stylish fashion-studio humans instead of blank mannequins!
 */
function buildSubtleFaceFeatures(group, model, disposables) {
  const isMale = model.gender === 'male';
  const browColor = new THREE.Color(model.hairColor || 0x261a16).multiplyScalar(0.85);
  const browMat = new THREE.MeshStandardMaterial({
    color: browColor,
    roughness: 0.72,
    metalness: 0.0,
  });
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b1514,
    roughness: 0.16,
    clearcoat: 0.85,
  });
  const lipColor = new THREE.Color(model.skinShadow || 0xa26d52).lerp(new THREE.Color(isMale ? 0x9c5a52 : 0xb85258), isMale ? 0.38 : 0.62);
  const lipMat = new THREE.MeshPhysicalMaterial({
    color: lipColor,
    roughness: isMale ? 0.56 : 0.34,
    clearcoat: isMale ? 0.08 : 0.35,
  });
  disposables.push(browMat, eyeMat, lipMat);

  // Subtle curved eyebrows & sleek sculpted lash arches (fashion-editorial look — no beady dots!)
  for (const side of [-1, 1]) {
    const browPts = [
      [side * 0.013, 0.697, -0.090],
      [side * 0.028, 0.701 + (isMale ? -0.001 : 0.002), -0.088],
      [side * 0.043, 0.695, -0.079],
    ];
    const bGeo = buildTaperedLockGeometry(
      browPts,
      isMale ? 0.0034 : 0.0024,
      isMale ? 0.0036 : 0.0026,
      0.0012,
      0.42,
      10,
      6
    );
    disposables.push(bGeo);
    const brow = new THREE.Mesh(bGeo, browMat);
    group.add(brow);

    // Graceful curved lash/lid arch hugging the socket contour smoothly
    const lashPts = [
      [side * 0.016, 0.681, -0.088],
      [side * 0.028, 0.684, -0.089],
      [side * 0.040, 0.681, -0.082],
    ];
    const lashGeo = buildTaperedLockGeometry(
      lashPts,
      0.0018,
      isMale ? 0.0024 : 0.0028,
      0.0015,
      0.45,
      10,
      6
    );
    disposables.push(lashGeo);
    const lash = new THREE.Mesh(lashGeo, eyeMat);
    group.add(lash);
  }

  // Soft natural sculpted lip pillow on lower face
  const lipGeo = new THREE.SphereGeometry(0.013, 16, 12);
  lipGeo.scale(1.30, isMale ? 0.36 : 0.44, 0.48);
  disposables.push(lipGeo);
  const lip = new THREE.Mesh(lipGeo, lipMat);
  lip.position.set(0, 0.629, -0.087);
  group.add(lip);
}

/**
 * Build the complete 3D Hair & Head-Styling Rig for the active model.
 */
export function createHairAndHeadRig(model) {
  const hs = model.heightScale || 1.0;
  const isMale = model.gender === 'male';
  const styleId = model.hairStyle || (isMale ? 'undercut' : 'ponytail');
  const hairBase = model.hairColor || 0x261814;
  const hairHighlight = model.hairHighlight || 0x523428;

  const root = new THREE.Group();
  root.scale.setScalar(hs);

  const disposables = [];
  const hairTex = createHairStrandTexture(hairBase, hairHighlight);
  disposables.push(hairTex);

  const hairMat = new THREE.MeshPhysicalMaterial({
    map: hairTex,
    color: 0xffffff,
    roughness: 0.36,
    metalness: 0.02,
    sheen: 0.65,
    sheenRoughness: 0.48,
    sheenColor: new THREE.Color(hairHighlight),
    clearcoat: 0.22,
    clearcoatRoughness: 0.42,
    side: THREE.DoubleSide,
  });
  disposables.push(hairMat);

  // Subtle face features (brows, eyes, lips)
  buildSubtleFaceFeatures(root, model, disposables);

  // Base sculpted cranial hair cap centered on exact cranium (0, 0.702, -0.006)
  const capRx = (isMale ? 0.080 : 0.077);
  const capRy = 0.100;
  const capRz = 0.097;
  const capPreset = styleId === 'undercut' ? 'maleShort' : styleId === 'wavyCrop' ? 'maleWavy' : 'female';
  const capGeo = buildSculptedHairCap(capRx, capRy, capRz, capPreset);
  disposables.push(capGeo);
  const capMesh = new THREE.Mesh(capGeo, hairMat);
  capMesh.position.set(0, 0.703, -0.005);
  capMesh.castShadow = true;
  root.add(capMesh);

  // Optional animated sway pivot for long ponytails / cascading ends!
  let swayPivot = null;
  let swayBaseRotX = 0;

  const addLock = (parent, pts, r0, r1, r2, flat = 0.56, segs = 22) => {
    const g = buildTaperedLockGeometry(pts, r0, r1, r2, flat, segs, 8);
    disposables.push(g);
    const m = new THREE.Mesh(g, hairMat);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  if (styleId === 'ponytail') {
    // --- ARIA: Sleek High Ponytail + Velvet Scrunchie + Soft Face-Framing Strands ---
    // Glossy swept crown strands hugging the exact cranium dome smoothly back toward the tie (no temple nubs!)
    for (let i = -3; i <= 3; i++) {
      const f = i / 3;
      const f2 = f * f;
      addLock(
        root,
        [
          [f * 0.048, 0.764 - f2 * 0.036, -0.068 + f2 * 0.036],
          [f * 0.064, 0.794 - f2 * 0.056, -0.004],
          [f * 0.036, 0.764 - f2 * 0.024, 0.072],
          [f * 0.010, 0.742, 0.098],
        ],
        0.011,
        0.013,
        0.008,
        0.44,
        16
      );
    }

    // Soft sleek face-framing curtain strands starting smoothly inside the hairline
    for (const side of [-1, 1]) {
      addLock(
        root,
        [
          [side * 0.028, 0.768, -0.062],
          [side * 0.066, 0.720, -0.062],
          [side * 0.074, 0.654, -0.048],
          [side * 0.062, 0.594, -0.032],
        ],
        0.009,
        0.010,
        0.0025,
        0.48,
        16
      );
    }

    // Sleek velvet rose-gold hair tie ring at upper-back crown
    const tieGeo = new THREE.TorusGeometry(0.022, 0.0085, 12, 24);
    const tieMat = new THREE.MeshPhysicalMaterial({
      color: 0xd94c78,
      roughness: 0.42,
      sheen: 0.85,
      sheenColor: new THREE.Color(0xff9ec2),
    });
    disposables.push(tieGeo, tieMat);
    const tie = new THREE.Mesh(tieGeo, tieMat);
    tie.position.set(0, 0.742, 0.100);
    tie.rotation.x = 0.52;
    root.add(tie);

    // Animated swaying ponytail group anchored at tie!
    swayPivot = new THREE.Group();
    swayPivot.position.set(0, 0.742, 0.100);
    root.add(swayPivot);

    const strandCount = 15;
    for (let i = 0; i < strandCount; i++) {
      const a = (i / strandCount) * Math.PI * 2;
      const ringR = i < 5 ? 0.008 : 0.019;
      const sx = Math.cos(a) * ringR;
      const sy = Math.sin(a) * ringR * 0.7;
      const spreadX = Math.cos(a) * (0.044 + (i % 3) * 0.014);
      const waveZ = 0.048 + Math.sin(a * 2.0 + i) * 0.014;
      const len = 0.30 + (i % 4) * 0.034;

      addLock(
        swayPivot,
        [
          [sx, sy, 0.0],
          [sx + spreadX * 0.48, sy + 0.028, 0.048],
          [spreadX * 0.88, -len * 0.34, 0.072 + waveZ * 0.25],
          [spreadX * 1.05, -len * 0.70, 0.048 + waveZ * 0.4],
          [spreadX * 0.78, -len, 0.068 + waveZ * 0.3],
        ],
        0.011,
        0.017,
        0.0035,
        0.58,
        22
      );
    }
  } else if (styleId === 'wavyCascade') {
    // --- SIENNA: Lush Voluminous Wavy Cascade flowing over upper back & shoulders ---
    swayPivot = new THREE.Group();
    swayPivot.position.set(0, 0.705, 0.012);
    root.add(swayPivot);

    // Crown volume waves + 20 lush layered S-wave locks draping smoothly down to mid-upper back!
    const totalLocks = 22;
    for (let i = 0; i < totalLocks; i++) {
      // Distribute from left temple (-115 deg) around back (0 deg) to right temple (+115 deg)
      const t = i / (totalLocks - 1);
      const angle = (t - 0.5) * Math.PI * 1.38; // radians around +Z back
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const isOuter = Math.abs(angle) > 1.05;
      const layer = i % 2;

      const crownX = sinA * 0.042;
      const crownZ = -0.010 + cosA * 0.048;
      const midR = isOuter ? 0.104 : 0.102 + layer * 0.012;
      const dropLen = isOuter ? 0.215 : 0.275 + layer * 0.048;

      const waveAmp = 0.018 * (layer === 0 ? 1 : -1);
      addLock(
        swayPivot,
        [
          [crownX, 0.095, crownZ],
          [sinA * midR, 0.035, cosA * midR + 0.008],
          [sinA * (midR + 0.022) + waveAmp * cosA, -dropLen * 0.36, cosA * (midR + 0.024) + 0.014],
          [sinA * (midR + 0.028) - waveAmp * cosA, -dropLen * 0.72, cosA * (midR + 0.016) + 0.018],
          [sinA * (midR + 0.018), -dropLen, cosA * (midR + 0.024) + 0.012],
        ],
        0.015,
        0.021,
        0.0045,
        0.54,
        22
      );
    }

    // Side-parted lush front crown sweep
    for (const side of [-1, 1]) {
      addLock(
        root,
        [
          [0.018, 0.788, -0.054],
          [side * 0.062, 0.768, -0.076],
          [side * 0.092, 0.706, -0.056],
          [side * 0.098, 0.618, -0.022],
        ],
        0.014,
        0.018,
        0.004,
        0.50,
        18
      );
    }
  } else if (styleId === 'clubBob') {
    // --- NOA: Chic Sleek Layered Parisian / Berghain Dancer Bob ---
    swayPivot = new THREE.Group();
    swayPivot.position.set(0, 0.705, 0.0);
    root.add(swayPivot);

    const bobLocks = 20;
    for (let i = 0; i < bobLocks; i++) {
      const t = i / (bobLocks - 1);
      const angle = (t - 0.5) * Math.PI * 1.48;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const isFront = Math.abs(angle) > 1.25;
      // Sleek chin-length curve angling slightly longer toward the front jawline!
      const bottomY = isFront ? -0.125 : -0.105 - (i % 2) * 0.014;
      const rMid = 0.094 + (i % 2) * 0.006;

      addLock(
        swayPivot,
        [
          [sinA * 0.034, 0.096, -0.008 + cosA * 0.042],
          [sinA * rMid, 0.032, cosA * rMid],
          [sinA * (rMid + 0.008), bottomY * 0.58, cosA * (rMid + 0.008)],
          // Crisp Parisian inward-tucked bevel at the tips!
          [sinA * (rMid - 0.014), bottomY, cosA * (rMid - 0.012)],
        ],
        0.014,
        0.019,
        0.0045,
        0.48,
        18
      );
    }

    // Sleek side-swept club bangs across brow
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      addLock(
        root,
        [
          [-0.025 + f * 0.016, 0.786, -0.056],
          [0.012 + f * 0.032, 0.758 - f * 0.012, -0.094 + f * 0.012],
          [0.056 + f * 0.026, 0.708 - f * 0.015, -0.072 + f * 0.018],
        ],
        0.011,
        0.014,
        0.0035,
        0.44,
        14
      );
    }
  } else if (styleId === 'undercut') {
    // --- MARCO: Sharp Athletic Textured Undercut / Swept Quiff ---
    // Layered swept-back top locks giving crisp volume and modern masculine texture
    for (let row = 0; row < 3; row++) {
      const count = row === 1 ? 6 : 5;
      for (let i = 0; i < count; i++) {
        const f = (i / (count - 1)) - 0.5; // -0.5 .. +0.5
        const x0 = f * (0.095 - row * 0.012);
        const zStart = -0.078 + row * 0.044;
        const lift = (1 - Math.abs(f) * 1.1) * (0.032 - row * 0.006);
        addLock(
          root,
          [
            [x0, 0.768 - Math.abs(f) * 0.016, zStart],
            [x0 * 1.08 + 0.008, 0.802 + lift, zStart + 0.042],
            [x0 * 0.96 + 0.012, 0.790 + lift * 0.45, zStart + 0.096],
          ],
          0.015,
          0.018,
          0.006,
          0.54,
          14
        );
      }
    }
  } else {
    // --- LEO: Warm Chestnut-Blonde Tousled Wavy Club Crop ---
    // Fuller tousled textured locks sweeping around crown, temples, and nape
    const count = 18;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const isFront = cosA < -0.35;
      const rCrown = 0.042;
      const rEdge = isFront ? 0.088 : 0.094;
      const endY = isFront ? 0.735 : 0.655 - Math.max(0, cosA) * 0.025;
      const curlX = Math.cos(i * 2.1) * 0.012;

      addLock(
        root,
        [
          [sinA * rCrown, 0.806, -0.006 + cosA * rCrown],
          [sinA * (rEdge + 0.006) + curlX, 0.770 + (isFront ? 0.022 : 0.0), -0.006 + cosA * (rEdge + 0.008)],
          [sinA * rEdge + curlX * 0.6, endY, -0.006 + cosA * rEdge],
        ],
        0.016,
        0.020,
        0.006,
        0.56,
        14
      );
    }
    // Extra crown waves on top
    for (let k = -2; k <= 2; k++) {
      addLock(
        root,
        [
          [k * 0.024, 0.785, -0.068],
          [k * 0.028 + 0.012, 0.822 - Math.abs(k) * 0.008, -0.015],
          [k * 0.026, 0.796 - Math.abs(k) * 0.010, 0.058],
        ],
        0.016,
        0.019,
        0.007,
        0.58,
        12
      );
    }
  }

  let swayAngleX = 0;
  let swayVelX = 0;
  let swayAngleZ = 0;
  let swayVelZ = 0;

  function update(dt, pelvisAccel) {
    if (!swayPivot || !pelvisAccel) return;
    // Gentle spring-damper secondary bounce on long hair / ponytail!
    const targetX = THREE.MathUtils.clamp(-pelvisAccel.y * 0.018 + pelvisAccel.z * 0.022, -0.28, 0.34);
    const targetZ = THREE.MathUtils.clamp(-pelvisAccel.x * 0.026, -0.26, 0.26);

    const k = 42.0;
    const c = 6.2;
    swayVelX += ((targetX - swayAngleX) * k - swayVelX * c) * dt;
    swayAngleX += swayVelX * dt;

    swayVelZ += ((targetZ - swayAngleZ) * k - swayVelZ * c) * dt;
    swayAngleZ += swayVelZ * dt;

    swayPivot.rotation.x = swayBaseRotX + swayAngleX;
    swayPivot.rotation.z = swayAngleZ;
  }

  function dispose() {
    for (const d of disposables) {
      d?.dispose?.();
    }
  }

  return { group: root, update, dispose };
}
