# tesla2-render-pilot

Remotion render jobs driven by GitHub Actions.

- **Pilot (done):** 10-beat sample rendered end-to-end in 97 seconds; template
  effects verified frame by frame.
- **Full render:** `.github/workflows/render.yml` reads `job.json` at the repo
  root (asset-bundle URL(s), composition id, output name), downloads and
  extracts the bundle into `public/`, renders the full composition, normalizes
  audio to −16 LUFS with the video stream copied and faststart set, splits the
  finished MP4 into ≤95MiB parts, and publishes the parts plus `checksums.txt`
  (MD5 of the full MP4) as a GitHub Release tagged `tesla2-full-<run number>`.

Reassemble a release: `cat tesla2-full.mp4.part-* > tesla2-full.mp4`, then
check the MD5 against `checksums.txt`.
