# Project Brief: Baguette Bird (working title)

A small 3D web game. The main character is a hand-drawn line bird (traced from a tattoo). He walks around a tiny spherical planet that is a miniature Paris, picks up a baguette from a boulangerie, and delivers it to a destination.

Drop this file and `bird.svg` into the project root, then use the starter prompt at the bottom.

---

## 1. Character: the bird

### Source
- Traced from a photo of a fine-line forearm tattoo
- Style: single-weight black line art, slightly wonky and hand-drawn, no fill
- Personality comes from the closed, content eye and the imperfect lines; keep both

### Asset
- `bird.svg` (viewBox `0 -100 900 1000`), facing left, parts grouped by id:
  - `legs` (`leg-back`, `leg-front`)
  - `body` (body outline and pointed tail)
  - `wing-folded` (scalloped wing on the body)
  - `head` (`head-neck-beak`, `eye`)
  - `wing-raised` (front wing lifted forward)

### Pivot points (SVG units)
- Head bob: rotate `head` around (300, 380)
- Wing flap: rotate `wing-raised` around (300, 470); positive rotation lifts the tip
- Legs: rotate each leg around its hip (back hip ~272,688; front hip ~350,690) for a walk cycle

### Animations already prototyped
- Line draw-on intro (stroke-dashoffset, staggered per part)
- Idle head bob: about -5deg to +3deg over ~3s
- Occasional wing flap: up to ~22deg, double flap
- Hop: squash, lift, land, with a flap

---

## 2. Game concept

### Core fantasy
- Super Mario Galaxy-style tiny planet, but the planet is Paris
- Tight city blocks of tall Parisian (Haussmann-style) buildings wrapping a small sphere
- The bird walks the streets; the world rotates under him as he moves

### Core loop (MVP)
- Spawn on the planet
- Find the boulangerie and pick up a baguette
- Deliver it to a destination marker
- Success moment, then optionally a new delivery

### Camera and movement
- Player stays roughly at the top of the screen view of the planet; the planet rotates beneath him (or camera follows player on the sphere surface, same feel)
- Gravity points to planet center; bird always stands upright relative to the surface
- Controls: WASD / arrow keys to walk, Space to hop, E or auto-pickup on contact
- Mobile: on-screen joystick (later)

### World look
- Haussmann buildings: cream limestone facades, blue-grey zinc mansard roofs, black wrought-iron balconies, chimney pots
- Narrow streets in a grid or radial layout across the sphere
- Optional landmarks as navigation anchors (small Eiffel Tower, a Seine strip, café awnings)
- Art direction should honor the bird: consider a line-art / ink outline style for the world too (toon shading plus outlines) so the character does not feel pasted in

### Bird rendering options
- Option A (simplest): 2D billboard sprite. Render the SVG to a canvas texture per frame or bake a small sprite sheet (walk, idle, hop, carry). Flip horizontally based on walk direction.
- Option B: 3D line geometry. Convert SVG paths to Three.js lines (SVGLoader) placed on a plane that always faces the camera. Keeps crisp lines and allows animating parts directly via the pivots above.
- Recommendation: start with Option B since the parts and pivots are already defined.

---

## 3. Suggested tech stack
- Vite + TypeScript
- Three.js (SVGLoader for the bird, simple procedural geometry for buildings)
- No physics engine needed for MVP: custom spherical movement and simple collision against building footprints
- Deploy target: static site (Vercel / Netlify / GitHub Pages)

---

## 4. Build milestones
1. Scaffold: Vite + Three.js, a sphere planet, camera, lighting
2. Spherical movement: a placeholder capsule walks on the sphere with surface-normal gravity and smooth camera follow
3. Bird: load `bird.svg`, render as camera-facing line art, add idle, walk cycle, hop
4. Paris: procedurally place Haussmann-style blocks on the sphere with streets between them; basic collision
5. Quest: boulangerie building with signage, baguette pickup (bird carries it in beak or under wing), delivery marker, success state
6. Polish: line-art shading on the world, ambient sound, simple UI (objective text, delivery count), mobile controls

---

## 5. Open questions to decide early
- Planet size and how many blocks (tight and readable vs. bigger to explore)
- Who receives the baguette (a café, an apartment door, another bird character)
- Single delivery vs. repeating timed deliveries with a score
- Color world vs. monochrome ink world to match the tattoo

---

## 6. Starter prompt for Claude Code

> Read PROJECT_BRIEF.md and bird.svg. Build milestones 1 and 2 first: a Vite + TypeScript + Three.js project with a small spherical planet, surface-normal gravity, and a placeholder character I can walk around with WASD while the camera follows smoothly. Keep code modular (planet, player, camera, input). Stop after milestone 2 so I can test the movement feel before we add the bird and Paris.
