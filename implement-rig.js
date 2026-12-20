import * as THREE from 'three';

/**
 * Virtual 3D Spanking Implement Rig (Hand, Club Paddle, Riding Crop / Whip)
 * + Persistent 3D Exact-Landing Shockwave & Contact Bullseye Markers
 *
 * Tracks BOTH live Webcam Dough-Cam hand motion AND Mouse hover/swipes in the 3D arena!
 * Each implement's striking face is centered at local (0, 0, 0) facing -Z so aligning
 * the rig's +Z axis to the cheek's outward worldNormal places the strike FLUSH on impact.
 */

export const IMPLEMENT_TYPES = {
  whip: { id: 'whip', label: '⚡ Whip', short: 'Whip' },
  flogger: { id: 'flogger', label: '🔥 Flog', short: 'Flog' },
  paddle: { id: 'paddle', label: '🏓 Paddle', short: 'Paddle' },
  hand: { id: 'hand', label: '🖐️ Hand', short: 'Hand' },
  none: { id: 'none', label: 'Off', short: 'Off' },
};

function createLandingStampTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Soft outer impact halo
  const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, 122);
  g.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.14, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.06)');
  g.addColorStop(0.74, 'rgba(255,255,255,0.0)');
  g.addColorStop(0.84, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.93, 'rgba(255,255,255,0.45)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Crisp inner precision landing crosshair ticks
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  const r0 = 26;
  const r1 = 52;
  for (let a = 0; a < 4; a++) {
    const ang = a * Math.PI * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  // Exact pinpoint center dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWhipMesh(leatherMat, metalMat, accentMat) {
  const group = new THREE.Group();
  // Angle shaft down-right (+X, -Y, +Z) so handle stays clear of the camera view of the target!
  const pivot = new THREE.Group();
  pivot.rotation.z = -0.58;
  pivot.rotation.x = 0.20;
  group.add(pivot);

  // Flexible diamond leather popper/flapper centered right at (0,0,0) striking face!
  const popperShape = new THREE.Shape();
  popperShape.moveTo(0, 0.044);
  popperShape.quadraticCurveTo(0.030, 0.018, 0.022, -0.028);
  popperShape.quadraticCurveTo(0, -0.046, -0.022, -0.028);
  popperShape.quadraticCurveTo(-0.030, 0.018, 0, 0.044);

  const popperGeo = new THREE.ExtrudeGeometry(popperShape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  popperGeo.translate(0, 0, -0.0025);
  const popper = new THREE.Mesh(popperGeo, leatherMat);
  popper.position.set(0, 0.004, 0.003);
  pivot.add(popper);

  // Glowing stitched neon accent diamond on the whip popper tip so landing spot POPS!
  const accentGeo = new THREE.RingGeometry(0.016, 0.022, 24);
  const accent = new THREE.Mesh(accentGeo, accentMat);
  accent.position.set(0, 0.006, 0.0085);
  pivot.add(accent);

  // Slender tapered riding-crop shaft extending downward from popper
  const shaftGeo = new THREE.CylinderGeometry(0.0042, 0.0072, 0.34, 14);
  const shaft = new THREE.Mesh(shaftGeo, leatherMat);
  shaft.position.set(0, -0.19, 0.008);
  pivot.add(shaft);

  // Brass collar ferrule
  const collarGeo = new THREE.CylinderGeometry(0.0095, 0.010, 0.018, 16);
  const collar = new THREE.Mesh(collarGeo, metalMat);
  collar.position.set(0, -0.355, 0.008);
  pivot.add(collar);

  // Wrapped ergonomic handle grip
  const gripGeo = new THREE.CylinderGeometry(0.0115, 0.0135, 0.135, 16);
  const grip = new THREE.Mesh(gripGeo, leatherMat);
  grip.position.set(0, -0.43, 0.008);
  pivot.add(grip);

  // Gold pommel cap + wrist loop
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 16, 12), metalMat);
  pommel.position.set(0, -0.50, 0.008);
  pivot.add(pommel);

  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.003, 8, 24), leatherMat);
  loop.position.set(0, -0.528, 0.008);
  pivot.add(loop);

  return { group, pivot };
}

function createBraidedLeatherTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181018';
  ctx.fillRect(0, 0, size, size);

  // Classic diagonal diamond-braid leather weave pattern
  const step = 16;
  for (let y = -size; y < size * 2; y += step) {
    for (let x = -size; x < size * 2; x += step) {
      ctx.fillStyle = '#291a26';
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 7, y);
      ctx.lineTo(x, y + 6);
      ctx.lineTo(x - 7, y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 200, 140, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  return tex;
}

/**
 * Build a supple flat leather strap ribbon along a 3D CatmullRomCurve3
 * with natural width taper, slight organic twist, and realistic flat strap cross-section!
 */
function buildLeatherFallRibbon(points, wStart = 0.0085, wMid = 0.0115, wTip = 0.0075, thickness = 0.0018, twistRad = 0.35, segs = 16) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segs, false);
  const positions = [];
  const indices = [];
  const pt = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const rN = new THREE.Vector3();
  const rB = new THREE.Vector3();

  // 4-corner flat strap cross-section (top-left, top-right, bottom-right, bottom-left)
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, pt);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    const tw = twistRad * u;
    const ct = Math.cos(tw);
    const st = Math.sin(tw);
    rN.copy(N).multiplyScalar(ct).addScaledVector(B, st);
    rB.copy(B).multiplyScalar(ct).addScaledVector(N, -st);

    const w = u < 0.45
      ? THREE.MathUtils.lerp(wStart, wMid, u / 0.45)
      : THREE.MathUtils.lerp(wMid, wTip, (u - 0.45) / 0.55);
    const hw = w * 0.5;
    const ht = thickness * 0.5;

    const corners = [
      [-hw, -ht],
      [hw, -ht],
      [hw, ht],
      [-hw, ht],
    ];
    for (const [cx, cy] of corners) {
      positions.push(
        pt.x + rN.x * cx + rB.x * cy,
        pt.y + rN.y * cx + rB.y * cy,
        pt.z + rN.z * cx + rB.z * cy
      );
    }
  }

  for (let i = 0; i < segs; i++) {
    const base = i * 4;
    const next = (i + 1) * 4;
    for (let s = 0; s < 4; s++) {
      const sNext = (s + 1) % 4;
      const a = base + s;
      const b = base + sNext;
      const c = next + sNext;
      const d = next + s;
      indices.push(a, b, c, a, c, d);
    }
  }
  // Cap tip end
  const tipBase = segs * 4;
  indices.push(tipBase, tipBase + 1, tipBase + 2, tipBase, tipBase + 2, tipBase + 3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildFloggerMesh(leatherMat, suedeMat, braidedMat, metalMat, accentMat) {
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.rotation.z = -0.52;
  pivot.rotation.x = 0.16;
  group.add(pivot);

  // Position collar below striking center so the lush draped falls land right across (0, 0, 0)!
  const collarY = -0.185;

  // Ergonomic contoured diamond-braided leather handle (LatheGeometry hourglass swell!)
  const handleProfile = [
    new THREE.Vector2(0.004, collarY - 0.195),
    new THREE.Vector2(0.017, collarY - 0.184),
    new THREE.Vector2(0.019, collarY - 0.165), // pommel Turk's head knot swell
    new THREE.Vector2(0.0155, collarY - 0.140),
    new THREE.Vector2(0.0145, collarY - 0.085), // contoured palm waist
    new THREE.Vector2(0.0165, collarY - 0.030),
    new THREE.Vector2(0.0205, collarY - 0.005), // upper Turk's head collar knot
    new THREE.Vector2(0.0180, collarY + 0.014),
  ];
  const gripGeo = new THREE.LatheGeometry(handleProfile, 22);
  const grip = new THREE.Mesh(gripGeo, braidedMat);
  grip.position.z = 0.012;
  pivot.add(grip);

  // Heavy gleaming brass collar band + glowing club accent ring
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0192, 0.0185, 0.020, 20), metalMat);
  collar.position.set(0, collarY + 0.004, 0.012);
  pivot.add(collar);

  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.0202, 0.0028, 10, 28), accentMat);
  glowRing.rotation.x = Math.PI * 0.5;
  glowRing.position.set(0, collarY + 0.013, 0.012);
  pivot.add(glowRing);

  // Gold pommel ferrule + D-ring + braided hanging wrist strap
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 16, 12), metalMat);
  pommel.position.set(0, collarY - 0.196, 0.012);
  pivot.add(pommel);

  const dRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0026, 8, 18), metalMat);
  dRing.position.set(0, collarY - 0.214, 0.012);
  pivot.add(dRing);

  const wristCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.005, collarY - 0.218, 0.012),
    new THREE.Vector3(-0.026, collarY - 0.268, 0.018),
    new THREE.Vector3(0.0, collarY - 0.296, 0.014),
    new THREE.Vector3(0.024, collarY - 0.266, 0.008),
    new THREE.Vector3(0.005, collarY - 0.218, 0.012),
  ]);
  const wristStrap = new THREE.Mesh(new THREE.TubeGeometry(wristCurve, 20, 0.0038, 6, false), leatherMat);
  pivot.add(wristStrap);

  // 26 lush, wide, supple flat leather & burgundy-suede falls arranged in a real 3D plume!
  // Emerge tightly clustered out of the brass collar, then arch & drape organically in flowing S-curves!
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, collarY + 0.012, 0.012);
  pivot.add(tailGroup);

  const tails = [];
  const rings = [
    { count: 14, rBase: 0.0135, spreadMax: 0.064, lenBase: 0.245, suede: false }, // outer obsidian leather cascade
    { count: 9,  rBase: 0.0082, spreadMax: 0.042, lenBase: 0.228, suede: true },  // lush burgundy-crimson suede mid-layer
    { count: 5,  rBase: 0.0035, spreadMax: 0.020, lenBase: 0.210, suede: false }, // plush inner core falls
  ];

  let idxCounter = 0;
  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const ring = rings[rIdx];
    for (let i = 0; i < ring.count; i++) {
      const a = (i / ring.count) * Math.PI * 2 + rIdx * 0.45;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Slight natural length & droop variation per strap so it NEVER looks like a rigid triangle!
      const jitter = Math.sin(idxCounter * 2.37) * 0.016;
      const len = ring.lenBase + jitter;
      const sx = cosA * ring.spreadMax * (0.88 + 0.24 * Math.abs(Math.sin(idxCounter * 1.7)));
      // Keep the fall plume flatter in Z so it drapes naturally across the curved buttock surface
      const sz = sinA * ring.spreadMax * 0.44;
      // Gentle S-curve droop: clustered near collar -> graceful outward bloom -> soft curling tips!
      const curlX = Math.sin(a + 0.9) * 0.014;
      const droopZ = -0.014 - (rIdx === 0 ? 0.008 : 0.0);

      const tailPivot = new THREE.Group();
      tailGroup.add(tailPivot);

      const pts = [
        new THREE.Vector3(cosA * ring.rBase, 0.0, sinA * ring.rBase * 0.72),
        new THREE.Vector3(cosA * (ring.rBase * 1.35) + sx * 0.22, len * 0.28, sinA * ring.rBase * 0.85 + sz * 0.22),
        new THREE.Vector3(sx * 0.72 + curlX * 0.5, len * 0.64, sz * 0.68 + droopZ * 0.55),
        new THREE.Vector3(sx * 1.05 + curlX, len * 0.88, sz * 0.92 + droopZ * 0.90),
        new THREE.Vector3(sx * 1.14 - curlX * 0.35, len, sz * 0.98 + droopZ * 1.15),
      ];

      const ribbonGeo = buildLeatherFallRibbon(
        pts,
        0.0085,
        ring.suede ? 0.0120 : 0.0110,
        0.0068,
        0.0020,
        (idxCounter % 2 === 0 ? 1 : -1) * (0.45 + (idxCounter % 3) * 0.22),
        14
      );
      const mat = ring.suede ? suedeMat : leatherMat;
      const tailMesh = new THREE.Mesh(ribbonGeo, mat);
      tailPivot.add(tailMesh);

      tails.push({
        pivot: tailPivot,
        cosA,
        sinA,
        ringIdx: rIdx,
        phase: idxCounter * 0.73,
      });
      idxCounter++;
    }
  }

  return { group, pivot, tails };
}

function buildPaddleMesh(leatherMat, metalMat, accentMat) {
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.rotation.z = -0.46;
  pivot.rotation.x = 0.14;
  group.add(pivot);

  // Rounded club paddle blade centered at (0, 0, 0)
  const w = 0.056;
  const h = 0.072;
  const r = 0.022;
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-w + r, -h);
  bladeShape.lineTo(w - r, -h);
  bladeShape.quadraticCurveTo(w, -h, w, -h + r);
  bladeShape.lineTo(w, h - r);
  bladeShape.quadraticCurveTo(w, h, w - r, h);
  bladeShape.lineTo(-w + r, h);
  bladeShape.quadraticCurveTo(-w, h, -w, h - r);
  bladeShape.lineTo(-w, -h + r);
  bladeShape.quadraticCurveTo(-w, -h, -w + r, -h);

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.0035,
    bevelSegments: 3,
  });
  bladeGeo.translate(0, 0, 0.002);
  const blade = new THREE.Mesh(bladeGeo, leatherMat);
  pivot.add(blade);

  // Neon VIP target border ring on the back of the paddle blade
  const rimPts = bladeShape.getPoints(32);
  const rimShape = new THREE.Shape(rimPts);
  const holePath = new THREE.Path();
  const iw = w - 0.008;
  const ih = h - 0.008;
  const ir = r - 0.005;
  holePath.moveTo(-iw + ir, -ih);
  holePath.lineTo(iw - ir, -ih);
  holePath.quadraticCurveTo(iw, -ih, iw, -ih + ir);
  holePath.lineTo(iw, ih - ir);
  holePath.quadraticCurveTo(iw, ih, iw - ir, ih);
  holePath.lineTo(-iw + ir, ih);
  holePath.quadraticCurveTo(-iw, ih, -iw, ih - ir);
  holePath.lineTo(-iw, -ih + ir);
  holePath.quadraticCurveTo(-iw, -ih, -iw + ir, -ih);
  rimShape.holes.push(holePath);

  const rimMesh = new THREE.Mesh(new THREE.ShapeGeometry(rimShape), accentMat);
  rimMesh.position.z = 0.0172;
  pivot.add(rimMesh);

  // Tapered handle neck + wrapped leather grip + gold rivets
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.052, 0.012), leatherMat);
  neck.position.set(0, -h - 0.024, 0.0075);
  pivot.add(neck);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.145, 16), leatherMat);
  grip.position.set(0, -h - 0.115, 0.0075);
  pivot.add(grip);

  for (const ry of [-h - 0.015, -h - 0.036]) {
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 8), metalMat);
    rivet.position.set(0, ry, 0.0145);
    pivot.add(rivet);
  }

  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 14, 10), metalMat);
  pommel.position.set(0, -h - 0.19, 0.0075);
  pivot.add(pommel);

  return { group, pivot };
}

function buildHandMesh(gloveMat, metalMat, accentMat) {
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.rotation.z = -0.34;
  pivot.rotation.x = 0.12;
  group.add(pivot);

  // Sleek velvet-gloved sculpted palm centered near (0, -0.005, 0.01)
  const palmGeo = new THREE.SphereGeometry(0.048, 20, 16);
  palmGeo.scale(1.04, 1.15, 0.34);
  const palm = new THREE.Mesh(palmGeo, gloveMat);
  palm.position.set(0, -0.014, 0.012);
  pivot.add(palm);

  // 4 gracefully tapered gloved fingers fanned slightly upward
  const fingers = [
    { x: -0.034, y: 0.034, len: 0.068, r: 0.0092, rz: 0.08 },
    { x: -0.011, y: 0.042, len: 0.078, r: 0.0096, rz: 0.02 },
    { x: 0.013, y: 0.039, len: 0.072, r: 0.0092, rz: -0.03 },
    { x: 0.035, y: 0.028, len: 0.056, r: 0.0080, rz: -0.10 },
  ];
  for (const f of fingers) {
    const fg = new THREE.CapsuleGeometry(f.r, f.len - f.r * 2, 6, 12);
    const fm = new THREE.Mesh(fg, gloveMat);
    fm.position.set(f.x, f.y + f.len * 0.25, 0.011);
    fm.rotation.z = f.rz;
    fm.scale.set(1.0, 1.0, 0.78);
    pivot.add(fm);
  }

  // Angled thumb
  const thumbGeo = new THREE.CapsuleGeometry(0.0105, 0.044, 6, 12);
  const thumb = new THREE.Mesh(thumbGeo, gloveMat);
  thumb.position.set(-0.056, -0.006, 0.010);
  thumb.rotation.z = 0.62;
  thumb.scale.set(1.0, 1.0, 0.80);
  pivot.add(thumb);

  // Sleek wrist + rose-gold club cuff trim
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.030, 0.072, 16), gloveMat);
  wrist.scale.set(1.15, 1.0, 0.62);
  wrist.position.set(0, -0.095, 0.012);
  pivot.add(wrist);

  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0042, 10, 24), metalMat);
  cuff.scale.set(1.15, 0.64, 1.0);
  cuff.rotation.x = Math.PI * 0.5;
  cuff.position.set(0, -0.125, 0.012);
  pivot.add(cuff);

  // Subtle glowing accent dot on back of glove knuckle for high visibility
  const gem = new THREE.Mesh(new THREE.CircleGeometry(0.011, 18), accentMat);
  gem.position.set(0, -0.010, 0.0295);
  pivot.add(gem);

  return { group, pivot };
}

export class VirtualImplementRig {
  constructor(parentScene, initialType = 'whip') {
    this.scene = parentScene;
    this.type = initialType;

    // Shared luxe club materials (velvet-noir leather + champagne gold hardware + live neon accent!)
    this.leatherMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a131c,
      roughness: 0.30,
      metalness: 0.08,
      clearcoat: 0.52,
      clearcoatRoughness: 0.24,
      sheen: 0.65,
      sheenColor: new THREE.Color(0x6d3556),
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
    });
    // Rich deep burgundy-crimson velvet suede for layered inner flogger falls
    this.suedeMat = new THREE.MeshPhysicalMaterial({
      color: 0x5c1129,
      roughness: 0.64,
      metalness: 0.02,
      sheen: 0.92,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(0xd64174),
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
    });
    this.braidedMat = new THREE.MeshPhysicalMaterial({
      map: createBraidedLeatherTexture(),
      color: 0xffffff,
      roughness: 0.36,
      metalness: 0.06,
      clearcoat: 0.35,
      transparent: true,
      opacity: 0.98,
    });
    this.metalMat = new THREE.MeshStandardMaterial({
      color: 0xffd46b,
      roughness: 0.24,
      metalness: 0.88,
      transparent: true,
      opacity: 0.98,
    });
    this.accentMat = new THREE.MeshBasicMaterial({
      color: 0xff47a3,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });

    this.root = new THREE.Group();
    this.root.visible = false;
    this.root.renderOrder = 6;
    parentScene.add(this.root);

    this.models = {
      whip: buildWhipMesh(this.leatherMat, this.metalMat, this.accentMat),
      flogger: buildFloggerMesh(this.leatherMat, this.suedeMat, this.braidedMat, this.metalMat, this.accentMat),
      paddle: buildPaddleMesh(this.leatherMat, this.metalMat, this.accentMat),
      hand: buildHandMesh(this.leatherMat, this.metalMat, this.accentMat),
    };
    Object.values(this.models).forEach((m) => this.root.add(m.group));
    this.setType(initialType);

    // Pooled 3D Landing Shockwave & Exact-Contact Bullseye Stamps (4 simultaneous rings!)
    this.stampTex = createLandingStampTexture();
    this.stamps = [];
    const stampGeo = new THREE.PlaneGeometry(0.16, 0.16);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.stampTex,
        color: 0xff47a3,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(stampGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 8;
      parentScene.add(mesh);
      this.stamps.push({ mesh, mat, age: 99, life: 0.85, baseScale: 1.0 });
    }
    this.stampCursor = 0;

    // Smooth tracking & ballistic strike state
    this.targetPos = new THREE.Vector3(0, -0.06, 0.35);
    this.targetNormal = new THREE.Vector3(0, 0, 1);
    this.curPos = new THREE.Vector3(0, -0.06, 0.35);
    this.curNormal = new THREE.Vector3(0, 0, 1);

    this.lastActiveMs = -9999;
    this.visibilityAlpha = 0;
    this.hoverWindup = 0;

    // Strike animation envelope
    this.strikeClock = 99;
    this.strikeDuration = 0.36;
    this.strikeMom = 0.6;
    this.strikeSwipeX = 0;
    this.strikeSwipeY = 0;
    this.strikeAnchorPos = new THREE.Vector3();
    this.strikeAnchorNrm = new THREE.Vector3(0, 0, 1);

    this._zAxis = new THREE.Vector3(0, 0, 1);
    this._qTarget = new THREE.Quaternion();
    this._qCur = new THREE.Quaternion();
  }

  setType(typeId) {
    this.type = typeId in IMPLEMENT_TYPES ? typeId : 'whip';
    for (const [k, m] of Object.entries(this.models)) {
      m.group.visible = k === this.type;
    }
    if (this.type === 'none') {
      this.root.visible = false;
    }
  }

  /**
   * Continuously aim/hover the 3D implement over the active surface point
   * (driven by EITHER live Webcam Dough-Cam motion OR mouse hover!).
   */
  setHoverTarget(worldPos, worldNormal, approachMomentum = 0, isWebcam = false) {
    if (this.type === 'none' || !worldPos) return;
    this.targetPos.copy(worldPos);
    if (worldNormal) this.targetNormal.copy(worldNormal).normalize();
    this.hoverWindup = THREE.MathUtils.clamp(approachMomentum, 0, 1);
    this.lastActiveMs = performance.now();
    if (this.visibilityAlpha < 0.05) {
      // Snap cleanly on first appearance so it doesn't fly across the entire room
      this.curPos.copy(this.targetPos);
      this.curNormal.copy(this.targetNormal);
    }
    if (isWebcam && approachMomentum > 0.32) {
      this.accentMat.color.setHex(approachMomentum > 0.66 ? 0xff47a3 : 0xffa94d);
    }
  }

  /**
   * Snap the 3D implement into the exact strike landing point and leave a glowing
   * 3D precision shockwave & bullseye marker right where it hit!
   */
  triggerStrike(worldPos, worldNormal, colorHex = 0xff47a3, momentum = 0.6, tangentVel = [0, 0, 0]) {
    if (!worldPos || !worldNormal) return;
    const nrm = worldNormal.clone().normalize();
    const mom = THREE.MathUtils.clamp(momentum, 0.1, 1.0);

    // 1. Always spawn exact 3D landing shockwave + bullseye crosshair right on the skin/underwear!
    const st = this.stamps[this.stampCursor];
    this.stampCursor = (this.stampCursor + 1) % this.stamps.length;
    st.mesh.position.copy(worldPos).addScaledVector(nrm, 0.009);
    st.mesh.quaternion.setFromUnitVectors(this._zAxis, nrm);
    st.mat.color.setHex(colorHex);
    st.age = 0;
    st.life = 0.72 + mom * 0.32;
    st.baseScale = 0.62 + mom * 0.68;
    st.mesh.visible = true;

    if (this.type === 'none') return;

    // 2. Drive the 3D Hand / Paddle / Whip through a crisp ballistic SMACK -> hitstop -> recoil!
    this.strikeAnchorPos.copy(worldPos);
    this.strikeAnchorNrm.copy(nrm);
    this.targetPos.copy(worldPos);
    this.targetNormal.copy(nrm);
    this.strikeClock = 0;
    this.strikeDuration = 0.30 + mom * 0.12;
    this.strikeMom = mom;
    this.strikeSwipeX = THREE.MathUtils.clamp(tangentVel[0] || 0, -1.6, 1.6);
    this.strikeSwipeY = THREE.MathUtils.clamp(tangentVel[1] || 0, -1.6, 1.6);
    this.accentMat.color.setHex(colorHex);
    this.lastActiveMs = performance.now();

    if (this.visibilityAlpha < 0.08) {
      this.curPos.copy(worldPos);
      this.curNormal.copy(nrm);
    }
  }

  step(dt, nowMs) {
    // 1. Animate pooled 3D exact-landing shockwave rings & contact crosshairs
    for (const st of this.stamps) {
      if (!st.mesh.visible) continue;
      st.age += dt;
      if (st.age >= st.life) {
        st.mesh.visible = false;
        continue;
      }
      const u = st.age / st.life;
      // Fast snap-in to full visibility, smooth radial expansion, crisp fade-out
      const scale = st.baseScale * (0.55 + 0.75 * Math.pow(u, 0.42));
      st.mesh.scale.setScalar(scale);
      st.mat.opacity = u < 0.12 ? u / 0.12 : Math.pow(1 - (u - 0.12) / 0.88, 1.65);
    }

    if (this.type === 'none') {
      this.root.visible = false;
      return;
    }

    // 2. Smooth fade-in while tracking/striking, graceful fade-out after 1.6s of inactivity
    const idleSec = (nowMs - this.lastActiveMs) / 1000;
    const isStriking = this.strikeClock < this.strikeDuration;
    const targetAlpha = isStriking ? 1.0 : idleSec < 1.35 ? 0.92 : 0.0;
    this.visibilityAlpha += (targetAlpha - this.visibilityAlpha) * Math.min(1, dt * (targetAlpha > this.visibilityAlpha ? 18 : 4.5));

    if (this.visibilityAlpha < 0.02) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    this.leatherMat.opacity = this.visibilityAlpha * 0.96;
    this.suedeMat.opacity = this.visibilityAlpha * 0.96;
    this.braidedMat.opacity = this.visibilityAlpha * 0.98;
    this.metalMat.opacity = this.visibilityAlpha * 0.98;
    this.accentMat.opacity = this.visibilityAlpha * 0.92;

    // 3. Interpolate position & surface orientation smoothly
    const followK = isStriking ? 1 - Math.exp(-dt * 36) : 1 - Math.exp(-dt * 16);
    const goalPos = isStriking ? this.strikeAnchorPos : this.targetPos;
    const goalNrm = isStriking ? this.strikeAnchorNrm : this.targetNormal;
    this.curPos.lerp(goalPos, followK);
    this.curNormal.lerp(goalNrm, followK).normalize();

    // 4. Compute strike standoff distance + dynamic whip/paddle swing pitch!
    let standoff = 0.095 + this.hoverWindup * 0.085;
    let swingPitch = 0.36 + this.hoverWindup * 0.48; // cocked back ready to strike
    let swingRoll = 0;

    if (isStriking) {
      this.strikeClock += dt;
      const u = THREE.MathUtils.clamp(this.strikeClock / this.strikeDuration, 0, 1);
      if (u < 0.16) {
        // Lightning-fast downward snap flush onto exact landing spot!
        const k = u / 0.16;
        const ease = 1 - Math.pow(1 - k, 3);
        standoff = THREE.MathUtils.lerp(0.11 + this.strikeMom * 0.07, 0.004, ease);
        swingPitch = THREE.MathUtils.lerp(0.65 + this.strikeMom * 0.45, -0.04, ease);
      } else if (u < 0.34) {
        // Crisp 55ms contact "hitstop" punch flush on cheek so player clearly sees exact landing spot!
        standoff = 0.004;
        swingPitch = -0.05 * this.strikeMom;
      } else {
        // Elastic spring recoil back to hover stance
        const k = (u - 0.34) / 0.66;
        const ease = 1 - Math.pow(1 - k, 2.2);
        standoff = THREE.MathUtils.lerp(0.004, 0.105, ease);
        swingPitch = THREE.MathUtils.lerp(-0.05, 0.40, ease);
      }
      swingRoll = this.strikeSwipeX * 0.18 * (1 - u);
    }

    this.root.position.copy(this.curPos).addScaledVector(this.curNormal, standoff);
    this._qTarget.setFromUnitVectors(this._zAxis, this.curNormal);
    this._qCur.slerp(this._qTarget, 1 - Math.exp(-dt * 24));
    this.root.quaternion.copy(this._qCur);

    // Apply dynamic wrist/whip cock-and-snap pitch to active implement pivot
    const activeModel = this.models[this.type];
    if (activeModel) {
      const baseZ = this.type === 'whip' ? -0.58 : this.type === 'flogger' ? -0.54 : this.type === 'paddle' ? -0.46 : -0.34;
      const baseX = this.type === 'whip' ? 0.20 : this.type === 'flogger' ? 0.18 : 0.14;
      // Rotate outward along +X around the handle base for realistic whip crack & paddle slap!
      activeModel.pivot.rotation.x = baseX - swingPitch;
      activeModel.pivot.rotation.z = baseZ + swingRoll;

      // Lush supple leather-fall radial bloom, whip-lag & organic secondary shimmer on the Flogger!
      if (this.type === 'flogger' && activeModel.tails) {
        const tSec = nowMs * 0.001;
        const uStrike = isStriking ? THREE.MathUtils.clamp(this.strikeClock / this.strikeDuration, 0, 1) : 1;
        // Falls wrap & bloom radially outward across the curved cheek on impact, then ripple softly on recoil!
        const impactBloom = isStriking
          ? Math.sin(Math.min(1, uStrike / 0.58) * Math.PI) * (0.24 + this.strikeMom * 0.34)
          : 0.03 + this.hoverWindup * 0.07;
        const lagX = isStriking
          ? (uStrike < 0.20 ? -0.32 * this.strikeMom : 0.24 * this.strikeMom * Math.pow(1 - uStrike, 1.4))
          : -0.14 - this.hoverWindup * 0.22;
        const rippleAmp = isStriking ? 0.14 * this.strikeMom * (1 - uStrike * 0.7) : 0.035 + this.hoverWindup * 0.05;

        for (const t of activeModel.tails) {
          const ringScale = t.ringIdx === 0 ? 1.15 : t.ringIdx === 1 ? 0.85 : 0.55;
          const wave = Math.sin(tSec * 14.0 + t.phase) * rippleAmp * ringScale;
          const sway = Math.cos(tSec * 11.5 + t.phase * 1.3) * rippleAmp * 0.7;
          t.pivot.rotation.z = -t.cosA * impactBloom * ringScale + sway;
          t.pivot.rotation.x = lagX + t.sinA * impactBloom * 0.75 * ringScale + wave;
        }
      }
    }
  }
}
