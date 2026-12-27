# Official NASA `.glb` Spacecraft Models

The following lightweight public-domain models from
[NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources) are installed
locally and loaded via `useGLTF` with automatic `THREE.Box3` normalization and
an `ErrorBoundary` / `Suspense` fallback:

- `iss.glb` (0.45 MB) — International Space Station (B)
- `hubble.glb` (1.62 MB) — Hubble Space Telescope (A)
- `jwst.glb` (0.96 MB) — James Webb Space Telescope (B)
- `juno.glb` (0.25 MB) — Juno (B)
- `cassini.glb` (0.39 MB) — Cassini-Huygens (B)
- `mro.glb` (1.16 MB) — Mars Reconnaissance Orbiter (C)
- `voyager.glb` (0.27 MB) — Voyager Probe (A) (shared by Voyager 1 & 2)

Missions without a bundled `.glb` (`maven`, `bepicolombo`, `europaclipper`)
render using OrbitalGuard's built-in PBR gold-foil & solar-cell miniatures.
To swap or add one, drop the `.glb` into this folder and add its entry to
`GLB_MODEL_REGISTRY` inside `web/src/components/SpacecraftModels.tsx`.
