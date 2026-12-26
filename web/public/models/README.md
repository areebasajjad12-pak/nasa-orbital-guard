# Optional Official NASA `.glb` Spacecraft Models

OrbitalGuard uses crisp PBR primitive miniatures by default so everything loads
offline and fast with zero external dependencies.

To swap in official free `.glb` models from [NASA 3D Resources](https://science.nasa.gov/3d-resources/):

1. Download any `.glb` model into this folder (`web/public/models/`), e.g.:
   - `iss.glb`
   - `hubble.glb`
   - `jwst.glb`
   - `juno.glb`
   - `cassini.glb`
   - `voyager1.glb`
   - `voyager2.glb`
   - `mro.glb`
   - `maven.glb`
   - `bepicolombo.glb`
   - `europaclipper.glb`
2. Register the file and desired scale in `GLB_MODEL_REGISTRY` inside
   `web/src/components/SpacecraftModels.tsx`.
