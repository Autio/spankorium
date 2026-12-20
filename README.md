# GluteSoftBody — Full-Body Soft-Body Physics Studio

A modular, framework-agnostic soft-body gluteal biomechanics engine paired with a full-body procedural anatomical 3D mannequin studio and fitted 3D underwear layer.

## Architecture

- **`glute-physics.js`** — Reusable physics solver (`GluteSoftBodyPhysics`, `TISSUE_PRESETS`):
  1. **Bilateral Nonlinear Macro-Oscillators:** 6-DOF translation + rotational shear for left & right cheeks with Ogden-style large-strain stiffening, contralateral shear coupling, and medial cleft contact constraint.
  2. **2D Curvilinear Wave PDE + Dermal Shear:** 56×48 damped elastic membrane stepped at a fixed `180 Hz` CFL-clamped symplectic timestep.
  3. **Volume-Preserving Poisson Bulge & Garment Support Coupling:** Continuous indentation creates an outward surrounding bulge collar; supportive garments modulate elastic stiffness and damping.
  4. **Active-Region Normal Recomputation:** Updates only compliant triangles (~1.0–1.3 ms/frame on an 18k-vertex full-body mesh).
- **`anatomy-mesh.js`** — Full head-to-toe watertight anatomical SDF meshed via non-uniform Dual Surface Nets + Newton-Raphson projection (`BODY_MODELS`: `Aria`, `Sienna`, `Noa`; `BOTTOM_SHAPES`: `Round / Bubble`, `Heart / Pear`, `Athletic / High`, `Square / Broad`, `Plush / Voluminous` + volume scale).
- **`underwear.js`** — Conforming 3D offset garment shell (`Cheeky`, `Bikini Brief`, `Thong`, `Boyshort`, `Sculpt Shorts`, `None`) with raised elastic waistband relief, intergluteal cloth-bridging tension, micro-knit fabric weave, 6 color swatches, and an optional matching studio bralette top.
- **`app.js` / `index.html` / `styles.css`** — Interactive Three.js studio with raycast tools (`Slap`, `Poke`, `Grab`, `Squeeze`), motion drivers (`Hop`, `Walk`, `Harmonic Shake`), camera framing presets (glute close-ups + full-body views), live oscilloscope telemetry, and diagnostic visualization modes.

## Running Locally

```bash
npx serve physics-sim -l 4173
```

Then open [http://localhost:4173](http://localhost:4173).
