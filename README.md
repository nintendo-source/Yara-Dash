# YARA DASH

A client-side procedural rhythm platformer for GitHub Pages.

## Level Studio
Open the **Level Studio** tab to compose levels on a 4/4 beat grid. Choose an object tool, click a beat lane to place it, or use Select to drag an object to another beat. The editor supports spikes, blocks, jump pads, energy orbs, elevated platforms, and ship portals.

- Set tempo (50–240 BPM), arrangement length, and snap resolution.
- Load an optional MP3 reference track (up to 200 MB); it is used for local playtesting only.
- Playtest the arrangement in the preview viewport.
- Save one working level in browser localStorage.
- Import/export validated `.yara.json` files to share levels manually.
- Keyboard shortcuts: V select, 1–6 choose tools, Delete remove, Space play/stop.

The first Level Studio release is a standalone editor/playtest sandbox. It does not yet convert user-authored arrangements into the endless-run generator, and community publishing requires a server-side service. Level files are portable JSON and can be used as the basis for a future public level library.

## GitHub Pages
This project uses static HTML, CSS and JavaScript. In repository Settings → Pages, deploy from the `main` branch and root folder. No build step is required.
