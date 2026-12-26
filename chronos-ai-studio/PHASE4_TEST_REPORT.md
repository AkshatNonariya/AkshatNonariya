# Phase 4 test report

## Audio and motion

- Rendered a 40-second Suez documentary review clip with the original
  Phase 3 narration, score, and effects (no replacement voice). The new mix
  centers and EQs speech, compresses it moderately, and separately attenuates
  and sidechain-ducks both the music and effects buses.
- Comparing the Phase 3 and Phase 4 uncompressed stereo masters, windowed
  spectral power in 20–140 Hz relative to 250–3500 Hz changed from -6.88 dB
  to -13.25 dB (6.37 dB lower bass-to-mid energy). This is an objective
  proxy for balance, not a speech intelligibility score.
- The Phase 4 master measured -16.5 LUFS and approximately -2.0 dB true peak
  before AAC encoding. Listening by ear was not available to the developer,
  so subjective clarity, exact spoken-word delivery and sound balance remain
  for the owner to judge.
- Used 720p / 24 FPS for the quick creative review; 1080p remains available
  in the full documentary renderer. Added direction-aware vessel icons,
  animated wakes and flow accents, a sixth conceptual canal-construction
  scene, and a more active illustration camera. Map relief is procedural,
  and the construction diagram is schematic, not an accurate survey or a
  fully animated 3D reenactment. Inspected seven extracted scene frames.
- Verified H.264/AAC stereo MP4 with optional English mov_text captions,
  exact 40-second duration, successful full decode.

## Production and upload

- 38/38 local unittest cases passed (26 prior + 2 new audio/motion + 10
  publisher cases). Node syntax check passed.
- Tested an actual render, approval and export; the actual revised
  six-shot documentary package imports into awaiting-script-approval.
- Tested OAuth state/PKCE and private credential storage, explicit final
  and upload approvals, media fingerprint, channel identity, private
  visibility receipt, duplicate prevention, resumable offset, expired
  sessions, restart recovery, untrusted session host rejection, and
  explicit thumbnail set via mocked Google HTTP responses.
- No actual Google account authorization, live upload, cloud hosting, or
  public publication was attempted. The external API needs the owner's
  configured OAuth client and channel consent. GitHub CI is separate from
  a real YouTube upload. See YOUTUBE_SETUP.md.
