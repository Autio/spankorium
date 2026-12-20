import * as THREE from 'three';

/**
 * 3D Fitted 360° Wraparound Underwear & Studio Garment Layer (Men & Women)
 *
 * Extracts a conforming 3D garment shell from the full-body anatomical mesh that
 * deforms with GluteSoftBodyPhysics every frame:
 *  - Mathematically guaranteed 360° closed wraparound on every body model & bottom shape
 *  - Supports Women's & Men's cuts: Cheeky, Bikini Brief, Thong, Boyshort, Boxer Brief, Sculpt Shorts
 *  - Raised 3D elastic waistband relief, intergluteal cloth-bridging tension, micro-knit weave,
 *    ribbed elastic waistband texture & double-needle hem stitching
 *  - Optional matching studio sports bralette top (for women)
 */

export const UNDERWEAR_STYLES = {
  cheeky: {
    id: 'cheeky',
    shaderId: 1,
    label: 'Cheeky',
    cleftBridge: 0.16,
    baseOffset: 0.0023,
    waistY: 0.056,
    waistBandWidth: 0.022,
    stiffnessMul: 1.03,
    dampingMul: 1.02,
  },
  bikini: {
    id: 'bikini',
    shaderId: 2,
    label: 'Bikini Brief',
    cleftBridge: 0.48,
    baseOffset: 0.0024,
    waistY: 0.052,
    waistBandWidth: 0.022,
    stiffnessMul: 1.05,
    dampingMul: 1.04,
  },
  thong: {
    id: 'thong',
    shaderId: 3,
    label: 'Thong',
    cleftBridge: 0.0,
    baseOffset: 0.0021,
    waistY: 0.064,
    waistBandWidth: 0.020,
    stiffnessMul: 1.0,
    dampingMul: 1.0,
  },
  boyshort: {
    id: 'boyshort',
    shaderId: 4,
    label: 'Boyshort',
    cleftBridge: 0.72,
    baseOffset: 0.0026,
    waistY: 0.058,
    waistBandWidth: 0.024,
    stiffnessMul: 1.08,
    dampingMul: 1.06,
  },
  boxer: {
    id: 'boxer',
    shaderId: 6,
    label: 'Boxer Briefs',
    cleftBridge: 0.76,
    baseOffset: 0.0028,
    waistY: 0.072,
    waistBandWidth: 0.032,
    stiffnessMul: 1.10,
    dampingMul: 1.08,
  },
  shorts: {
    id: 'shorts',
    shaderId: 5,
    label: 'Sculpt Shorts',
    cleftBridge: 0.62,
    baseOffset: 0.0029,
    waistY: 0.132,
    waistBandWidth: 0.036,
    stiffnessMul: 1.15,
    dampingMul: 1.12,
  },
  none: {
    id: 'none',
    shaderId: 0,
    label: 'None (Bare)',
    cleftBridge: 0.0,
    baseOffset: 0.0,
    waistY: 0.0,
    waistBandWidth: 0.0,
    stiffnessMul: 1.0,
    dampingMul: 1.0,
  },
};

export const UNDERWEAR_COLORS = [
  { id: 'noir', label: 'Obsidian Noir', hex: '#1e2028', trimHex: '#383d4f', roughness: 0.68 },
  { id: 'crimson', label: 'Crimson Rose', hex: '#9e2b3d', trimHex: '#c44257', roughness: 0.62 },
  { id: 'ivory', label: 'Arctic Ivory', hex: '#e9e6e0', trimHex: '#d2cdc4', roughness: 0.70 },
  { id: 'cobalt', label: 'Cobalt Slate', hex: '#2a4a70', trimHex: '#476d9a', roughness: 0.64 },
  { id: 'sage', label: 'Sage Olive', hex: '#466152', trimHex: '#628270', roughness: 0.66 },
  { id: 'gold', label: 'Birthday Gold', hex: '#b8862b', trimHex: '#e2b14e', roughness: 0.56 },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Create the 3D conforming 360° garment geometry & shader material.
 */
export function createUnderwearRig(meshData, initialStyleId = 'cheeky', initialColorId = 'noir', showTop = true) {
  const restPos = meshData.restPositions;
  const indices = meshData.indices;
  const hs = meshData.heightScale || 1.0;
  const isMale = meshData.model?.gender === 'male';
  const pelvisMaxX = meshData.armExcludeX;
  const chestW = meshData.model?.chestWidth || (isMale ? 0.168 : 0.132);
  const shoulderW = meshData.model?.shoulderWidth || (isMale ? 0.216 : 0.176);

  const srcToGarment = new Int32Array(restPos.length / 3);
  srcToGarment.fill(-1);

  const srcIndicesList = [];
  const garmentTris = [];

  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    const cx = (restPos[a * 3] + restPos[b * 3] + restPos[c * 3]) / 3;
    const cy = (restPos[a * 3 + 1] + restPos[b * 3 + 1] + restPos[c * 3 + 1]) / 3;
    const yN = cy / hs;
    const acx = Math.abs(cx);

    // Arm-aware torso envelope: stays strictly inside the ribcage/armpit line below yN = 0.39
    // so NO fabric ever bleeds onto the inner upper arms, while wrapping cleanly over shoulders!
    const inPelvis = yN >= -0.31 && yN <= 0.20 && acx < pelvisMaxX;
    const upperMaxX = yN > 0.39 ? shoulderW - 0.018 : chestW + 0.016;
    const inTorsoTop = yN >= 0.03 && yN <= 0.525 && acx < upperMaxX;
    if (!inPelvis && !inTorsoTop) continue;

    const tri = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const sIdx = tri[k];
      let gIdx = srcToGarment[sIdx];
      if (gIdx === -1) {
        gIdx = srcIndicesList.length;
        srcToGarment[sIdx] = gIdx;
        srcIndicesList.push(sIdx);
      }
      garmentTris.push(gIdx);
    }
  }

  const gVertCount = srcIndicesList.length;
  const srcMap = new Uint32Array(srcIndicesList);
  const gPos = new Float32Array(gVertCount * 3);
  const gNrm = new Float32Array(gVertCount * 3);
  const gRest = new Float32Array(gVertCount * 3);
  const gStrain = new Float32Array(gVertCount);

  for (let i = 0; i < gVertCount; i++) {
    const s3 = srcMap[i] * 3;
    const i3 = i * 3;
    gRest[i3] = restPos[s3];
    gRest[i3 + 1] = restPos[s3 + 1];
    gRest[i3 + 2] = restPos[s3 + 2];
    gPos[i3] = restPos[s3];
    gPos[i3 + 1] = restPos[s3 + 1];
    gPos[i3 + 2] = restPos[s3 + 2];
    gNrm[i3] = meshData.restNormals[s3];
    gNrm[i3 + 1] = meshData.restNormals[s3 + 1];
    gNrm[i3 + 2] = meshData.restNormals[s3 + 2];
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(gPos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const nrmAttr = new THREE.BufferAttribute(gNrm, 3);
  nrmAttr.setUsage(THREE.DynamicDrawUsage);
  const strainAttr = new THREE.BufferAttribute(gStrain, 1);
  strainAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('normal', nrmAttr);
  geometry.setAttribute('aRestPos', new THREE.BufferAttribute(gRest, 3));
  geometry.setAttribute('aStrain', strainAttr);
  geometry.setIndex(
    gVertCount > 65535
      ? new THREE.BufferAttribute(new Uint32Array(garmentTris), 1)
      : new THREE.BufferAttribute(new Uint16Array(garmentTris), 1)
  );

  const colorCfg = UNDERWEAR_COLORS.find((c) => c.id === initialColorId) || UNDERWEAR_COLORS[0];
  const styleCfg = UNDERWEAR_STYLES[initialStyleId] || UNDERWEAR_STYLES.cheeky;

  const uniforms = {
    uStyle: { value: styleCfg.shaderId },
    uShowTop: { value: showTop ? 1.0 : 0.0 },
    uIsMale: { value: isMale ? 1.0 : 0.0 },
    uHeightScale: { value: hs },
    uPelvisHalfW: { value: meshData.pelvisHalfWidth || 0.180 },
    uChestW: { value: chestW },
    uShoulderW: { value: shoulderW },
    uFabricColor: { value: new THREE.Color(colorCfg.hex) },
    uTrimColor: { value: new THREE.Color(colorCfg.trimHex) },
    // Party game target highlight + rare red-cross hazard pass-through
    uTargetCenter: { value: new THREE.Vector3(0, -10, 0) },
    uTargetRadius: { value: 0.06 },
    uTargetPulse: { value: 0.0 },
    uTargetColor: { value: new THREE.Color(0xffc947) },
    uHazardCenter: { value: new THREE.Vector3(0, -10, 0) },
    uHazardRadius: { value: 0.056 },
    uHazardPulse: { value: 0.0 },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: colorCfg.roughness,
    metalness: 0.0,
    sheen: 0.55,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(colorCfg.trimHex),
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aRestPos;
        attribute float aStrain;
        varying vec3 vGarmentRest;
        varying float vGarmentStrain;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGarmentRest = aRestPos;
        vGarmentStrain = aStrain;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uStyle;
        uniform float uShowTop;
        uniform float uIsMale;
        uniform float uHeightScale;
        uniform float uPelvisHalfW;
        uniform float uChestW;
        uniform float uShoulderW;
        uniform vec3 uFabricColor;
        uniform vec3 uTrimColor;
        uniform vec3 uTargetCenter;
        uniform float uTargetRadius;
        uniform float uTargetPulse;
        uniform vec3 uTargetColor;
        uniform vec3 uHazardCenter;
        uniform float uHazardRadius;
        uniform float uHazardPulse;
        varying vec3 vGarmentRest;
        varying float vGarmentStrain;

        // Guaranteed 360-degree wraparound garment SDF (negative = inside garment)
        vec2 evalBottomGarment(vec3 p, float styleId) {
          float y = p.y / uHeightScale;
          float ax = abs(p.x);
          float z = p.z;
          float hipFrac = clamp(ax / max(0.15, uPelvisHalfW), 0.0, 1.0);
          float isBack = smoothstep(-0.025, 0.035, z);
          float isFront = 1.0 - isBack;

          if (y > 0.18 || y < -0.29) return vec2(1.0, 0.0);

          // 1: CHEEKY / BRAZILIAN (360-degree closed hip strap!)
          if (styleId < 1.5) {
            float topY = 0.044 + 0.024 * pow(hipFrac, 1.5) - 0.012 * isFront * (1.0 - hipFrac);
            float frontBotRaw = -0.182 + 0.195 * pow(hipFrac, 1.45);
            float backBotRaw = -0.178 + 0.135 * smoothstep(0.08, 0.72, hipFrac) + 0.060 * pow(hipFrac, 2.0);
            // Guarantee at least 3.6 cm smooth side hip strap all the way around!
            float botY = min(mix(frontBotRaw, backBotRaw, isBack), topY - 0.036);
            float d = max(y - topY, botY - y);
            float band = smoothstep(0.023, 0.016, topY - y) * step(y, topY + 0.002);
            float hem = smoothstep(0.009, 0.004, y - botY);
            return vec2(d, max(band, hem * 0.65));
          }

          // 2: CLASSIC BIKINI BRIEF (360-degree closed hip band!)
          if (styleId < 2.5) {
            float topY = 0.050 + 0.014 * hipFrac - 0.010 * isFront * (1.0 - hipFrac);
            float frontBotRaw = -0.182 + 0.180 * pow(hipFrac, 1.55);
            float backBotRaw = -0.180 + 0.060 * smoothstep(0.15, 0.75, hipFrac) + 0.105 * pow(hipFrac, 2.1);
            // Guarantee at least 4.8 cm continuous side hip coverage 360 degrees!
            float botY = min(mix(frontBotRaw, backBotRaw, isBack), topY - 0.048);
            float d = max(y - topY, botY - y);
            float band = smoothstep(0.023, 0.016, topY - y);
            float hem = smoothstep(0.009, 0.004, y - botY);
            return vec2(d, max(band, hem * 0.65));
          }

          // 3: SLEEK ANATOMICAL THONG (continuous 360° hip waistband + contoured front + sleek back cleft T-strap)
          if (styleId < 3.5) {
            float topY = 0.042 + 0.028 * pow(hipFrac, 1.35) - 0.010 * isFront * (1.0 - hipFrac);
            // Full 360-degree continuous elastic hip strap (always 2.0 cm tall all around!)
            float dBand = max(y - topY, (topY - 0.020) - y);

            // Front contoured V-panel cleanly tucked into the 360° waistband & narrowing smoothly to perineum
            float frontBot = min(-0.178 + 0.205 * pow(hipFrac, 1.38), topY - 0.020);
            float dFront = max(y - topY, frontBot - y);
            dFront = max(dFront, smoothstep(0.005, 0.032, z) * 0.25);

            // Back V-yoke tapering smoothly into a crisp narrow intergluteal cleft strap (NO wide lower flap!)
            float yokeW = 0.046 * smoothstep(-0.025, 0.042, y);
            float backWidth = 0.010 + yokeW;
            float dBackStrap = max(ax - backWidth, max(y - topY, -0.176 - y));
            dBackStrap = max(dBackStrap, smoothstep(0.018, -0.022, z) * 0.25);

            // Smooth z-bounded perineal gusset connecting front & back strictly underneath (zero protruding rear tab!)
            float gussetW = mix(0.021, 0.010, smoothstep(-0.045, 0.022, z));
            float dGussetZ = max(z - 0.028, -0.055 - z);
            float dGusset = max(max(ax - gussetW, dGussetZ), max(y + 0.132, -0.186 - y));

            float d = min(min(dBand, dFront), min(dBackStrap, dGusset));
            float band = smoothstep(0.020, 0.014, topY - y);
            return vec2(d, max(band, 0.26));
          }

          // 4: BOYSHORT / ATHLETIC TRUNK (full 360° sporty brief)
          if (styleId < 4.5) {
            float topY = 0.058 - 0.006 * isFront * (1.0 - hipFrac);
            float botY = -0.186 - 0.008 * isBack * (1.0 - smoothstep(0.1, 0.8, hipFrac));
            float d = max(y - topY, botY - y);
            float band = smoothstep(0.026, 0.019, topY - y);
            float hem = smoothstep(0.011, 0.005, y - botY);
            return vec2(d, max(band, hem * 0.6));
          }

          // 5: HIGH-WAIST SCULPT SHORTS (full 360° athletic compression)
          if (styleId < 5.5) {
            float topY = 0.132 - 0.008 * isFront * (1.0 - hipFrac);
            float botY = -0.256;
            float d = max(y - topY, botY - y);
            float band = smoothstep(0.037, 0.030, topY - y);
            float hem = smoothstep(0.013, 0.006, y - botY);
            float scrunch = exp(-pow(ax / 0.010, 2.0)) * isBack * smoothstep(-0.16, -0.06, y) * smoothstep(0.08, 0.02, y);
            return vec2(d, clamp(max(band, hem * 0.65) + scrunch * 0.4, 0.0, 1.0));
          }

          // 6: MEN'S BOXER BRIEFS (full 360° tailored trunk with wide ribbed designer waistband & contour seams)
          float topY = 0.072 - 0.008 * isFront * (1.0 - hipFrac);
          float botY = -0.236;
          float d = max(y - topY, botY - y);
          float band = smoothstep(0.035, 0.027, topY - y);
          float bandStripe = exp(-pow((topY - y - 0.017) / 0.0032, 2.0)) * 0.85;
          float hem = smoothstep(0.012, 0.005, y - botY);
          // Subtle front contour pouch/fly piping trim on boxer briefs
          float flySeam = exp(-pow((ax - 0.042) / 0.0038, 2.0)) * isFront * smoothstep(-0.15, -0.08, y) * smoothstep(0.035, 0.008, y);
          return vec2(d, clamp(max(max(band, bandStripe), hem * 0.65) + flySeam * 0.45, 0.0, 1.0));
        }

        // Gender-aware matching studio top:
        //   - Women: Seamless Racerback Sports Bra / Crop Bralette (connected over shoulders!)
        //   - Men:   Fitted Berlin Club Tank / Athletic Singlet (extends cleanly to waistband!)
        vec2 evalTopGarment(vec3 p) {
          float y = p.y / uHeightScale;
          float ax = abs(p.x);
          float z = p.z;
          float isBack = smoothstep(-0.015, 0.028, z);

          if (uIsMale > 0.5) {
            // --- MEN'S FITTED CLUB TANK TOP ---
            if (y < 0.045 || y > 0.520) return vec2(1.0, 0.0);
            float hemY = 0.056;
            // Clean athletic scoop neckline in front & higher athletic back
            float frontNeck = 0.415 + 0.068 * smoothstep(0.042, 0.095, ax);
            float backNeck = 0.432 + 0.052 * smoothstep(0.048, 0.100, ax);
            float neckY = mix(frontNeck, backNeck, isBack);
            // Smooth deep athletic armhole cutout on outer sides
            float armLimitX = mix(0.195, 0.128, smoothstep(0.28, 0.44, y));
            float dArm = ax - armLimitX;
            // Connected broad shoulder straps wrapping 100% over trapezius top
            float dStrap = max(abs(ax - 0.098) - 0.028, max(0.36 - y, y - 0.515));
            float dTorso = max(max(hemY - y, y - neckY), dArm);
            float d = min(dTorso, dStrap);
            float trim = max(smoothstep(0.014, 0.007, y - hemY), smoothstep(0.011, 0.005, abs(y - neckY)));
            return vec2(d, trim * 0.72);
          }

          // --- WOMEN'S SEAMLESS RACERBACK SPORTS BRALETTE ---
          if (y < 0.235 || y > 0.515) return vec2(1.0, 0.0);
          float underbust = 0.248 + 0.004 * isBack;
          // Flattering smooth U-scoop front neckline curving up into shoulder straps
          float frontNeck = 0.366 + 0.068 * smoothstep(0.036, 0.092, ax);
          // Back panel sweeps smoothly into a connected racerback!
          float backTop = 0.332 + 0.030 * (1.0 - smoothstep(0.0, 0.11, ax));
          float topEdge = mix(frontNeck, backTop, isBack);
          // Smooth curved side-armhole transition while keeping a continuous 5.4cm side band 360°!
          float armCut = smoothstep(0.098, 0.158, ax) * 0.058;
          float topClamped = max(topEdge - armCut, underbust + 0.054);
          // Strictly clip at the lateral ribcage wall so fabric never leaks onto the inner arm!
          float ribLimitX = uChestW + 0.014;
          float dBody = max(max(underbust - y, y - topClamped), ax - ribLimitX);

          // Continuous shoulder straps:
          //  - In front (z < 0.01) & over shoulder top (y > 0.44): sits at ax = 0.084
          //  - Sweeping down the back (z > 0.01, y in 0.31..0.46): curves gracefully inward to racerback center (ax = 0.038)!
          float backT = isBack * smoothstep(0.465, 0.325, y);
          float strapCenterX = mix(0.084, 0.036, backT);
          float strapHalfW = mix(0.016, 0.022, backT);
          // Racerback spine bridge joins both straps cleanly between shoulder blades
          float dStrap = max(abs(ax - strapCenterX) - strapHalfW, max(0.315 - y, y - 0.508));
          float dRacerYoke = max(ax - 0.056, max(0.305 - y, y - 0.375));
          dRacerYoke = max(dRacerYoke, (1.0 - isBack) * 0.25);

          float d = min(dBody, min(dStrap, dRacerYoke));
          float band = smoothstep(0.024, 0.016, y - underbust);
          float edgeTrim = smoothstep(0.009, 0.004, -d) * 0.45;
          return vec2(d, max(band, edgeTrim));
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 gRes = vec2(1.0, 0.0);
        if (uStyle > 0.5) {
          gRes = evalBottomGarment(vGarmentRest, uStyle);
        }
        if (uShowTop > 0.5 && uStyle > 0.5) {
          vec2 tRes = evalTopGarment(vGarmentRest);
          if (tRes.x < gRes.x) gRes = tRes;
        }

        if (gRes.x > 0.0) discard;

        float weaveA = sin(vGarmentRest.x * 460.0) * sin(vGarmentRest.y * 460.0);
        float weaveB = sin(vGarmentRest.z * 420.0 + vGarmentRest.y * 280.0);
        float knit = 0.96 + 0.04 * (0.65 * weaveA + 0.35 * weaveB);

        float rib = 0.91 + 0.09 * sin(atan(vGarmentRest.x, vGarmentRest.z + 0.001) * 140.0);
        float trimFactor = clamp(gRes.y, 0.0, 1.0);
        vec3 baseCol = mix(uFabricColor * knit, uTrimColor * rib, trimFactor * 0.72);

        float edgeShade = smoothstep(0.0, -0.0045, gRes.x);
        float stitchLine = exp(-pow((gRes.x + 0.0055) / 0.0012, 2.0)) * 0.14;
        baseCol *= (0.72 + 0.28 * edgeShade);
        baseCol += vec3(stitchLine) * 0.35;
        baseCol += uTrimColor * clamp(vGarmentStrain * 0.12, 0.0, 0.14);

        // High-contrast pigment + dark outline directly in diffuseColor so targets POP on pure WHITE underwear!
        if (uTargetPulse > 0.01) {
          float distT = length(vGarmentRest - uTargetCenter);
          float outerDark = exp(-pow((distT - uTargetRadius * 0.92) / 0.009, 2.0));
          float innerDark = exp(-pow((distT - uTargetRadius * 0.68) / 0.007, 2.0));
          float ringMask = exp(-pow((distT - uTargetRadius * 0.80) / 0.0085, 2.0));
          float coreFill = smoothstep(uTargetRadius * 0.78, uTargetRadius * 0.18, distT) * 0.55;
          // Dark backing rim makes cyan/amber/pink pop on bright Arctic Ivory fabric!
          baseCol = mix(baseCol, vec3(0.03, 0.04, 0.07), clamp((outerDark + innerDark) * 0.82, 0.0, 0.88));
          baseCol = mix(baseCol, uTargetColor, clamp(coreFill + ringMask * 0.96, 0.0, 0.98));
        }
        if (uHazardPulse > 0.01) {
          vec3 dh = vGarmentRest - uHazardCenter;
          float distH = length(dh);
          if (distH < uHazardRadius * 1.45) {
            float ringDark = exp(-pow((distH - uHazardRadius * 0.96) / 0.009, 2.0));
            float ringH = exp(-pow((distH - uHazardRadius * 0.84) / 0.008, 2.0));
            float diag1 = abs(dh.x - dh.y) * 0.7071;
            float diag2 = abs(dh.x + dh.y) * 0.7071;
            float crossMask = smoothstep(uHazardRadius * 0.74, uHazardRadius * 0.56, length(dh.xy));
            float crossDark = max(exp(-pow(diag1 / 0.012, 2.0)), exp(-pow(diag2 / 0.012, 2.0))) * crossMask;
            float crossBar = max(exp(-pow(diag1 / 0.0072, 2.0)), exp(-pow(diag2 / 0.0072, 2.0))) * crossMask;
            float fillMask = smoothstep(uHazardRadius * 0.86, uHazardRadius * 0.25, distH) * 0.48;
            baseCol = mix(baseCol, vec3(0.05, 0.01, 0.02), clamp((ringDark + crossDark) * 0.88, 0.0, 0.92));
            baseCol = mix(baseCol, vec3(0.98, 0.08, 0.14), clamp(fillMask + ringH * 0.95 + crossBar * 0.98, 0.0, 0.98));
          }
        }

        diffuseColor.rgb *= baseCol;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uTargetPulse > 0.01) {
          float distT = length(vGarmentRest - uTargetCenter);
          float coreGlow = exp(-pow(distT / max(0.01, uTargetRadius * 0.78), 2.0));
          float ring = exp(-pow((distT - uTargetRadius * 0.80) / 0.0085, 2.0));
          totalEmissiveRadiance += uTargetColor * (coreGlow * 0.28 + ring * 0.85) * uTargetPulse;
        }
        if (uHazardPulse > 0.01) {
          vec3 dh = vGarmentRest - uHazardCenter;
          float distH = length(dh);
          if (distH < uHazardRadius * 1.45) {
            float ringH = exp(-pow((distH - uHazardRadius * 0.84) / 0.008, 2.0));
            float diag1 = abs(dh.x - dh.y) * 0.7071;
            float diag2 = abs(dh.x + dh.y) * 0.7071;
            float crossMask = smoothstep(uHazardRadius * 0.74, uHazardRadius * 0.56, length(dh.xy));
            float crossBar = max(exp(-pow(diag1 / 0.0072, 2.0)), exp(-pow(diag2 / 0.0072, 2.0))) * crossMask;
            totalEmissiveRadiance += vec3(1.0, 0.08, 0.14) * (ringH * 0.95 + crossBar * 1.25) * uHazardPulse;
          }
        }`
      );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.visible = styleCfg.shaderId > 0;

  let activeStyle = styleCfg;

  function updateFromPhysics(physics) {
    if (!mesh.visible) return;

    const outPos = physics.outPos;
    const outNrm = physics.outNrm;
    const outStrain = physics.vertexStrain;
    const baseOff = activeStyle.baseOffset;
    const bridge = activeStyle.cleftBridge;
    const waistY = activeStyle.waistY;
    const bandW = activeStyle.waistBandWidth;

    for (let i = 0; i < gVertCount; i++) {
      const sIdx = srcMap[i];
      const s3 = sIdx * 3;
      const i3 = i * 3;

      const rx = gRest[i3];
      const ry = gRest[i3 + 1];
      const rz = gRest[i3 + 2];
      const yN = ry / hs;

      const nx = outNrm[s3];
      const ny = outNrm[s3 + 1];
      const nz = outNrm[s3 + 2];

      const bandBump =
        bandW > 0
          ? 0.0014 *
            smoothstep(waistY - bandW - 0.008, waistY - bandW * 0.4, yN) *
            smoothstep(waistY + 0.015, waistY - 0.002, yN)
          : 0;
      const off = baseOff + bandBump;

      let px = outPos[s3] + nx * off;
      let py = outPos[s3 + 1] + ny * off;
      let pz = outPos[s3 + 2] + nz * off;

      if (bridge > 0.01 && rz > 0.03 && yN < 0.06 && yN > -0.185) {
        const ax = Math.abs(rx);
        if (ax < 0.040) {
          const cx = 1.0 - ax / 0.040;
          const vEnv = smoothstep(-0.185, -0.115, yN) * smoothstep(0.055, -0.025, yN);
          const zEnv = smoothstep(0.03, 0.095, rz);
          pz += 0.011 * bridge * cx * cx * vEnv * zEnv;
        }
      }

      gPos[i3] = px;
      gPos[i3 + 1] = py;
      gPos[i3 + 2] = pz;
      gNrm[i3] = nx;
      gNrm[i3 + 1] = ny;
      gNrm[i3 + 2] = nz;
      gStrain[i] = outStrain[sIdx];
    }

    posAttr.needsUpdate = true;
    nrmAttr.needsUpdate = true;
    strainAttr.needsUpdate = true;
  }

  function setStyle(styleId) {
    activeStyle = UNDERWEAR_STYLES[styleId] || UNDERWEAR_STYLES.cheeky;
    uniforms.uStyle.value = activeStyle.shaderId;
    mesh.visible = activeStyle.shaderId > 0;
    return activeStyle;
  }

  function setColor(colorId) {
    const c = UNDERWEAR_COLORS.find((item) => item.id === colorId) || UNDERWEAR_COLORS[0];
    uniforms.uFabricColor.value.set(c.hex);
    uniforms.uTrimColor.value.set(c.trimHex);
    material.roughness = c.roughness;
    material.sheenColor.set(c.trimHex);
  }

  function setShowTop(visible) {
    uniforms.uShowTop.value = visible ? 1.0 : 0.0;
  }

  function setTargetHighlight(targetState) {
    const p = targetState?.primary;
    if (p && p.center) {
      uniforms.uTargetCenter.value.set(p.center.x, p.center.y, p.center.z);
      uniforms.uTargetRadius.value = p.radius;
      uniforms.uTargetPulse.value = p.pulse;
      uniforms.uTargetColor.value.setHex(p.color);
    } else {
      uniforms.uTargetPulse.value = 0;
    }
    const h = targetState?.hazard;
    if (h && h.center) {
      uniforms.uHazardCenter.value.set(h.center.x, h.center.y, h.center.z);
      uniforms.uHazardRadius.value = h.radius;
      uniforms.uHazardPulse.value = h.pulse;
    } else {
      uniforms.uHazardPulse.value = 0;
    }
  }

  function dispose() {
    geometry.dispose();
    material.dispose();
  }

  return {
    mesh,
    updateFromPhysics,
    setStyle,
    setColor,
    setShowTop,
    setTargetHighlight,
    getActiveStyle: () => activeStyle,
    dispose,
  };
}
