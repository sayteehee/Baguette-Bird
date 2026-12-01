# Baguette Bird

Tiny-planet Paris delivery game. See `PROJECT_BRIEF.md`.

Current state: milestones 1–5 plus the core loop, *la tournée* (the morning round):

- Orders come in from three cafés and six neighbours, up to three at a time,
  each with its own coloured ticket, marker and ground arrow.
- Pick up every waiting order at the boulangerie in one go (they appear under
  the bird's wing). Bread cools from the moment it leaves the oven: steam and the
  ticket's warmth bar show how hot it still is.
- Plan your route: each ground arrow follows the streets to its stop (it points
  you round corners) and shows the walking distance. Tickets show the distance
  and a forecast: the hatched part of the warmth bar is the heat the walk there
  will cost, and the label says whether it'll arrive hot, warm or cold.
- Deliver: hot bread tips 3 €, lukewarm 2 €, cold 1 €. Nothing fails, it just tips less.
  Neighbours wait at their front door, or up on a balcony: hop (Space) to reach those.
- Six orders make a round; the tally card shows your tips and time, and the best
  round is kept in localStorage. Rules (orders per round, cooling time, …) are
  constants at the top of `src/deliveries.ts`.

## Run

```
npm install
npm run dev
```

## Controls

- WASD / arrows: walk (relative to the camera)
- Space: hop
- Drag: orbit the camera around the player
- "Movement tuning" panel (top right): live-tweak every feel parameter. Defaults are in `src/config.ts`.

## Layout

- `src/config.ts`: all movement and camera tunables
- `src/input.ts`: keyboard and drag state
- `src/planet.ts`: the paved sphere
- `src/bird.ts`: `bird.svg` stroked into flat line art on a camera-facing card, cut out of paper (a cream fill and halo behind the ink so he reads against busy streets); part pivots, draw-on, animations, steam off warm bread and a crust that pales as it cools. The SVG's `wing-raised` group is the baguette: hidden until pickup. `lineBird()` makes the still copies the customers use
- `src/city.ts`: cube-sphere street grid, Haussmann blocks (facades, mansards, chimneys), tree squares, collision
- `src/ground.ts`: cobbled roads, flagstone sidewalks with inked curbs, zebra crossings
- `src/props.ts`: instanced street trees (platane, box-pruned tilleul, marronnier, peuplier, cerisier), green and flowering bushes, and lampposts
- `src/shops.ts`: ground-floor businesses (fromagerie, tabac, pharmacie, librairie, …), awnings and blade signs, all from one sign atlas
- `src/flags.ts`: waving tricolores on rooftop flagpoles and angled wall poles
- `src/eiffel.ts`: the Eiffel Tower as ink line work
- `src/sky.ts`: drifting toon clouds (the sky gradient is the page background in `style.css`)
- `src/dust.ts`: ink dust rings when the bird lands
- `src/cubesphere.ts`: cube-sphere face grid and flat-shaded geometry helper
- `src/styles.ts`: building styles (classic, faubourg ×2, grand, brick): facade, roof kind, proportions, colour palettes
- `src/textures.ts`: canvas-drawn facades per style, zinc/slate/tile roofs, cobblestone and sidewalk textures
- `src/ink.ts`: line-art shading: world-space pen hatching in toon shadow bands, and a depth-edge ink outline pass (the bird is drawn crisp on top)
- `src/shaderPatch.ts`: stacks shader tweaks (hatching, cutout) on one material
- `src/cutout.ts`: see-through circle so buildings never hide the bird
- `src/deliveries.ts`: the round: order queue, pickup and drop-off, warmth and tips, markers, route arrows with distance tags, tickets HUD with arrival forecasts, tally card
- `src/streets.ts`: the street network as a graph; walking distances and corner-aware directions to any stop
- `src/customers.ts`: neighbour birds (in berets) at front doors and on balconies; they fidget while waiting and cheer on delivery
- `src/storefront.ts`: shop signs, café awning and tables, marker icons (bread, cup, door, balcony) with a ticket-coloured ring
- `src/player.ts`: spherical movement (the surface frame rotates around the planet centre), hop, squash and stretch
- `src/cameraRig.ts`: follow camera whose up vector tracks the surface normal
- `src/toon.ts`: toon ramp and inverted-hull ink outlines
