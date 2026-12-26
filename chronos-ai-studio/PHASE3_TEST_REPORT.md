# Phase 3 documentary renderer verification

- 26 local unittest cases passed, including the existing 21 and five new
  documentary tests. New tests cover camera interpolation, distance-based
  route animation, timeline validation, differing rendered frames, archive
  path rejection, real FFmpeg production, and both approval gates.
- The 40-second Suez pilot bundle was imported successfully into an isolated
  SQLite project: five shots, seven narration cue rows, and
  `awaiting_script_approval`. No final release was approved.
- The pilot is an original example, not a remake of the reference video.
  Coastline geography is Natural Earth data; terrain shading is illustrative,
  the construction image is a generated reconstruction and the shipping
  paths are approximate. Source URLs are in the timeline.
- Audio stems were created independently, inspected for duration and levels,
  and mixed with loudness normalization, score ducking and peak limiting.
  Exact spoken words, pronunciation and subjective audio balance still need
  listening review because audio playback was unavailable in the execution context.
- The GitHub CI workflow will run the expanded suite. Cloud hosting and
  automated generation of new documentary shot plans are not yet verified.
