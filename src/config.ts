// All movement-feel tunables live here. They are also exposed live in the
// tuning panel (top-right) so you can adjust them while walking around.
export const CONFIG = {
  planetRadius: 20,

  // Walking
  walkSpeed: 6, // surface units per second
  accel: 10, // how fast we reach walk speed (higher = snappier)
  decel: 12, // how fast we stop when keys are released
  turnSpeed: 12, // how fast the character turns to face its move direction
  airControl: 0.5, // fraction of ground control while hopping

  playerRadius: 0.4, // how close to the curb the bird can walk

  // Hop
  gravity: 30,
  jumpSpeed: 9,
  jumpBuffer: 0.12, // seconds a Space press is remembered before landing

  // Camera
  camDistance: 7, // behind the player, along the surface
  camHeight: 11, // above the surface at the player
  camLookAhead: 1.5, // look this far in front of the player
  camLookHeight: 0.5, // look at this height above the player's feet
  camPosDamping: 6, // higher = camera sticks tighter to its target
  camUpDamping: 6, // higher = camera roll follows the surface faster
  camFollowRate: 1.5, // how quickly the camera swings behind the player
  camJumpFollow: 0.5, // fraction of hop height the camera follows
  mouseSensitivity: 0.005,
  cutoutRadius: 0.16, // see-through circle around the bird, as a fraction of screen height

  // City
  cityGrid: 4, // blocks per cube-face side (6 faces → 96 cells)
  streetWidth: 2.6, // cobbled road, curb to curb
  sidewalkWidth: 0.7,
  curbHeight: 0.08,
  // Building heights, roofs and window spacing are per style, in styles.ts.
  inkLineWidth: 2, // building outlines, in pixels

  // Ink look
  hatchSpacing: 0.13, // world units between pen strokes
  hatchStrength: 0.6, // 0 = no hatching
  hatchMid: 0.62, // shade level below which single hatching starts
  hatchDark: 0.47, // shade level below which cross-hatching starts
  edgeThreshold: 0.06, // depth-edge sensitivity (lower = more lines)
  edgeStrength: 0.9,

  // Sky
  cloudCount: 40,

  // Bird
  birdHeight: 2.2, // world units, head to toes
  birdStrokeWidth: 12, // in SVG units (the tattoo file uses 9)
  birdStepRate: 11, // walk-cycle speed at full walk speed
  birdDrawDuration: 0.45, // seconds per line in the draw-on intro
};

export type Config = typeof CONFIG;
