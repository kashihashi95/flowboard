# Flowboard

Live demo: https://kashihashi95.github.io/flowboard/

![A Flowboard board: a "Ship a feature" section with a decision diamond, labeled connectors and the bottom toolbar](docs/media/flowboard-hero.png)

A FigJam-style flowchart editor that runs entirely in the browser, with no account and no server.

## The problem it solves

Online whiteboards need an account, keep your diagrams on someone else's server, and can't easily be written or read by an AI assistant. Flowboard keeps every board on your own machine (browser storage, a local workspace folder, or a single self-contained HTML file) and round-trips boards through a plain Markdown format that both people and AI tools can write by hand.

![Dragging a connector out of a shape onto empty canvas adds a new connected shape](docs/media/flowboard-connector.gif)

*Drag a connector out of a shape and let go on empty canvas: a new shape appears, already connected.*

![Tidy up rearranging a messy board into a layered flowchart](docs/media/flowboard-tidy.gif)

*Tidy up turns a messy board into a neat layered flowchart.*

## Tech stack

- React 19 + TypeScript
- Vite 8 (with `vite-plugin-singlefile` for the one-file HTML build)
- SVG rendering, Canvas for PNG/JPG/PDF export, File System Access API for workspace folders
- oxlint for linting

## Build and run

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # static site in dist/
npm run build:single # one self-contained HTML file in dist-single/ (what GitHub Pages serves)
npm run preview      # serve the dist/ build locally
```

## Configuration

None. There are no environment variables, API keys or servers: boards autosave to the browser's local storage and can be saved to a folder you choose.

## How I built it

I built Flowboard with Claude Code, directing the agent feature by feature and reviewing each change. It is a single-page React app with no backend; the Flowboard Markdown format ([FLOWBOARD-MARKDOWN.md](FLOWBOARD-MARKDOWN.md)) was designed so an assistant can generate or edit a whole board as text.

## Features

### Canvas & shapes

- Unbounded canvas with smooth zoom from 2% to 1600%: scroll to pan, Ctrl/⌘ + scroll or pinch to zoom, hold Space or use the hand tool to drag.
- Flowchart shapes: process, terminal, decision, ellipse, input/output, database, preparation, plus sticky notes and free text.
- Select, marquee-select, move with alignment guides, resize, Alt-drag to duplicate, copy/paste, layer order, arrow-key nudging.
- 11 fill colors, separate outline color/thickness/dashes, shape switching, any text size (type a number).
- Sections like FigJam: draw one (Shift+S) or wrap the selection in a new section (Ctrl/⌘+Alt+G); moving, copying or exporting a section brings its contents.
- Images: paste from the clipboard, drag files onto the board, or upload; resize keeps proportions.
- Snapping: while you drag a shape, it snaps into line with a connected shape so the connector runs straight (and a dragged connector segment snaps into line with the others).
- Equal spacing: while you drag a shape, it snaps so its gap to the shape above, below or beside it matches a gap already on screen (or sits exactly halfway between two shapes), and pink markers show the matching gaps with their size, like FigJam. Hold Alt to drag without snapping.
- Auto-size: shapes grow wider as you type (then wrap and grow taller) and shrink back when text is removed. Resize a shape by hand to fix its width; it then only grows taller.
- Physics (the graph button): the board wobbles like Obsidian's graph view (connected shapes pull together, others push apart) and settles into the Tidy up layout; drag shapes around while it runs and they spring back to their tidy spots. Click the button again to stop and put every shape back where it was (one undo step brings the physics layout back).
- Tidy up (the button beside Physics) rearranges the board into a layered flowchart (sections kept together and in order) and routes every connector around shapes and words, in separate lanes, with ports spread along each side.
- Light and dark mode follow the system setting.

### Connectors

- Connectors that stay attached when shapes move, with elbow, curved or straight routing, arrowheads at either end, dashed lines, three thicknesses and labels. Drag a label to slide it along its line. Connectors on a shared trunk with the same label show it once, as a stack with a count (click it to select them all, double-click to rename them all). Connectors with different labels that leave the same point run in their own touching lanes beside the trunk, each in its own color, and any lines that run side by side (after Tidy up too) are drawn touching, at any thickness, with corners that bend around each other and a band that stays side by side all the way into the box, and a dragged segment snaps into the lane beside a differently labeled line instead of on top of it. Select several connectors to **Merge** them (one shared label, renaming one renames all, one trunk) or **Unmerge** them (each keeps its own lane and label).
- Hover a shape and drag one of its blue dots to connect it; click a dot to add the next step in that direction, already connected.
- Drag a connector out of a shape and let go on empty canvas: a new shape appears there, connected, ready for its text. Shift+click a shape to edit its text straight away; Ctrl/⌘+click adds to the selection.
- Hold Ctrl with shapes selected (any kind, including sections and images): four arrows open at the pointer. Move onto one (or click it) to pick the side the connectors leave from. Then move up and let go of Ctrl for a new shape on that side of the selection, connected from every selected shape; or move down and let go to pull connectors from that side of all of them, then click the shape to connect them to (Esc or a click on empty canvas cancels). Clicking a choice works too. Ctrl shortcuts, Ctrl+click and Ctrl+scroll are unaffected: the menu waits about a third of a second and steps aside if another key, a click or a scroll comes first.
- Eight arrowhead styles for either end of a connector.
- Connector segments: select an elbow connector and drag the handle on any straight piece to slide it, like FigJam; clicking the Elbow style again resets the route.
- Attaching anywhere: drop a connector end on a shape's outline and it stays where you dropped it; near the middle of a side it snaps firmly to that side's anchor; dropped deeper inside, it picks the best side.
- Pinning to a spot in an image: drop a connector end anywhere inside an image (away from its edge), such as on a button in a screenshot, and it stays pinned to that spot when the image is moved or resized. A dot marks the spot when that end has no arrowhead. In Markdown: `shot@40%,25%`.
- Boxes on images: draw or drop a shape wholly inside an image and it is pinned there: it moves and resizes with the image, is see-through so the picture shows, and keeps its size when you type in it. Drag it off the image to unpin it. In Markdown: `on=shot@70%,66%,20%,17%`.
- Shared trunks: connectors leaving the same point (or arriving at one) bend at the same place, so their shared stretch is one overlapping line.
- Loose ends: select a connector whose end isn't attached and pick a shape from its toolbar to add that shape there, already connected.
- Crossing connectors: when a connector crosses another of the same color, it is shown in a hue of its own (connectors that share a shape are left alone). Turn it off in the menu: Color crossing connectors.
- Go to the other end: select a connector and press the jump button in its toolbar (Shift+J) to pan to its far end at the current zoom; press again to come back. With several connectors, or a shape selected, it zooms out to fit every shape at the other ends. The shapes you land on glow for 5 seconds.

### Text & links

- Rich text in shapes: bold, italic, underline, strikethrough, text color, alignment, bulleted and numbered lists.
- Link points: while editing text, select words and press Ctrl/⌘+Shift+K (or the link button); drag the small dot after them to attach a connector to exactly that phrase, or drop a connector end onto it. Drag straight out of highlighted words to draw a connector from them (the filled dot beside the words works too).
- Reuse a link: while editing text, type `{` to list the links already on the board; keep typing to narrow it, then pick one with Enter, Tab or a click, or close the brace (`{some words}`) to make those words a link. Press Esc after `{` to type a literal brace. It is inserted as a link point and joined by a dashed connector to every other place that link appears.
- While editing, resting the pointer on words that are a link elsewhere on the board shows a small "Link" chip; click it to make them a link point joined to the other copies.

### Export & saving

- Export like FigJam: the entire board or just the selection, as PNG, JPG, SVG or PDF, at 0.5×–4×, with or without a background. Copy as PNG (Ctrl/⌘+Shift+C), and save/open a local copy as JSON.
- Exports: PNG and PDF are drawn in tiles and stitched, so any board exports at 4x detail; JPG steps down only if the browser can't draw it. With a workspace set, Save and Export write into the workspace folder.
- HTML export: Flowboard itself with the board built in, as one file you can double-click to open and keep editing.
- Markdown (.md) import and export in Flowboard Markdown, a hand-writable format covering every feature (see FLOWBOARD-MARKDOWN.md). Boards written without positions are laid out automatically; exports include a Mermaid preview for Obsidian.
- Saving everything: .md (what Save to workspace writes) holds the whole board, plus a hidden history block at the end with the timeline (each track point stored as the changes since the one before, pictures stored once), the view and the toggles. A Flowboard .html (Export → HTML, which goes into the workspace folder when one is set) also carries the timeline's track points, the view and the Diff, Flow and crossing-color toggles; open it directly or with Open file. Older .json saves still open. Menu → Download Markdown guide saves FLOWBOARD-MARKDOWN.md from the app itself.
- Workspace folder (Chrome/Edge): Menu → Workspace to choose a folder. It lists the charts in it; Ctrl+S saves back to the open file (or a new .md named after the board), Ctrl+Shift+S saves under a new name. The folder is remembered; the browser asks once per visit to use it again. A flowboard.html opened from your computer (a file:// page) can't get the folder back, because Chrome never shows that prompt there: Ctrl+S then opens the system Save dialog (once per visit; later saves go straight to that file) and the panel's Open… uses the system Open dialog.
- Workspaces: the Workspace panel lists every folder you've used, to switch between them.
- Cloud storage: the Workspace panel can connect Google Drive, OneDrive or Dropbox instead of a local folder, in any browser and on phones. Each person signs in to their own account, and Flowboard only gets the narrowest access each service offers (Drive: files Flowboard made; OneDrive and Dropbox: an Apps/Flowboard folder). Boards save there as .md; a board opened from the cloud saves itself two seconds after each change. A chip beside the board name shows Saved, Saving…, Offline (the save waits and goes through when the connection is back), Changed elsewhere (click to replace it or keep both), or Sign in to save. Needs the app on a web address (not a file opened from disk) and app IDs set up as below.
- Aesthetic (bottom-right bar): pick what a keystroke does while you edit a shape's text. Glow lights the shape itself; Rings, Soft waves, Dot wave, Shape echo and Water send a wave of the key's color across the board; Off does nothing. Fine-tune sets the waves' strength, reach and speed, and whether the shape still glows too. The Style tab swaps the dotted board for a live background drawn on the graphics card: a koi pond (koi swimming over river stones, and every key makes a real ripple in the water), the same pond as pixel art, or a sky lake that mirrors stars in the dark theme and clouds in the light one. Settings are kept per browser, not in the board. With reduced motion turned on in your system, nothing moves.
- Updates: Help (?) shows the version. **Check for updates** asks the live site which version it serves, only when you click it; nothing about your board is sent. To update a saved .html, open it with **Open file** in the latest Flowboard and export it again.

### Review & history

- Undo/redo for every change.
- Find on the board (Ctrl/Cmd+F or the magnifier at bottom right) searches every shape, section title and connector label, ignoring capitals, accents and formatting. Results are grouped by section; clicking one (or Enter / Shift+Enter) brings it into view at a readable zoom, and the matches stay highlighted on the board.
- Track points and Diff: the Diff button (bottom right) has **Start track**, which saves the board as it is now as a track point. Diff compares with the latest track point: "Highlight changes on the board" (Shift+D) shows what's new or edited since then. Opening a file starts its history with an "Opened" point. **Timeline** lists every point (rename one with ✎ or by double-clicking its name): pick one to see what changed since then, or two to compare them, with removed things shown in red. **Export diff…** there exports what the picked comparison shows as new or edited (plus the shapes a new connector joins), in any format.
- Flow view: the Flow button (bottom right, Shift+F) runs dots along every connector the way its arrow points (both ways when it has arrows at both ends). It only shows on screen, never in exports.

### Touch

- Touch and phones (built for the Galaxy Z Fold: folded cover screen and unfolded inner screen): pinch to zoom, one finger to pan or move shapes, double-tap to edit, hold for a menu (edit, duplicate, delete, select several, select an area, paste). Handles and buttons grow on touch screens. On a narrow screen the style bar docks under the top bar, the zoom bar folds into a "⋯" button and menus slide up from the bottom. Folding or unfolding keeps the middle of the board in place. Help (?) lists the gestures.

Press `?` in the app for the full shortcut list.

## Code map

| File | What's in it |
| --- | --- |
| `src/types.ts` | Document model (shapes, connectors), color palette |
| `src/geometry.ts` | Anchors, connector routing, text wrapping, bounds |
| `src/store.ts` | Undo/redo history, document operations, local storage, example board |
| `src/render.tsx` | SVG drawing of shapes and connectors (also used for export) |
| `src/richtext.ts` | Rich text model, wrapping/layout, editor HTML conversion |
| `src/TextEditing.tsx` | Rich text editor, formatting toolbar, font size box |
| `src/images.ts` | Reading and shrinking image files |
| `src/App.tsx` | Canvas interaction, toolbars, style bar, dialogs |
| `src/exporter.ts` | SVG, PNG, JPG and PDF rendering, downloads, clipboard |
| `src/ExportPanel.tsx` | The export dialog |
| `src/bigexport.ts` | Full-detail PNG and PDF of large boards, drawn in tiles and stitched |
| `src/layout.ts` | Layered flowchart layout: Tidy up, and boards written without positions |
| `src/route.ts` | Routes connectors around shapes and words, in separate lanes |
| `src/physics.ts` | Physics: springs to the Tidy up layout plus a fading force layout (connected shapes pull together, others push apart) |
| `src/crossing.ts` | Gives crossing connectors of the same color a color of their own |
| `src/gapsnap.ts` | Equal-spacing snap while dragging shapes (FigJam-style gap matching) |
| `src/mdformat.ts` | Flowboard Markdown: reading and writing boards as text |
| `src/markdown.ts` | The .md file: Mermaid preview for Obsidian plus the board in Flowboard Markdown |
| `src/history.ts` | The hidden history block at the end of a .md (timeline, view, toggles) |
| `src/workspace.ts` | Workspace folders through the File System Access API |
| `src/WorkspacePanel.tsx` | The Workspace panel |
| `src/cloud/useCloud.ts` | Cloud storage as a workspace: connect, list, open, autosave, offline retry, conflicts |
| `src/cloud/providers.ts` | Google Drive, OneDrive and Dropbox behind one small interface |
| `src/cloud/oauth.ts` | Sign-in pop-up (PKCE) and the pop-up's return to the main window |
| `src/cloud/config.ts` | The app IDs for each cloud service |
| `src/cloud/types.ts` | Shared cloud types and errors |
| `src/cloud/SyncChip.tsx` | The save status chip beside the board name |
| `src/diff.ts` | How a newer board differs from an older one (Diff) |
| `src/tracks.ts` | Track points, stored in IndexedDB |
| `src/TimelinePanel.tsx` | The Timeline panel |
| `src/search.ts` | Find on the board |
| `src/version.ts` | This build's version and Check for updates |

## License

Flowboard is free for personal and other noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). It is source-available, not open source: commercial use needs a separate license, by agreement. To ask about one, contact me through [my GitHub profile](https://github.com/kashihashi95).

One exception: anyone, including a company, may use Flowboard free of charge to run, take or facilitate the training module [Keep AI Coding Agents Consistent with a Source-of-Truth Board](https://github.com/kashihashi95/agent-source-of-truth-training) and its lab. The exact wording is at the top of [LICENSE](LICENSE).

## Cloud storage setup

Each service needs Flowboard registered once, which gives an app ID (a public value, not a secret). Put the IDs in `src/cloud/config.ts` (or set `VITE_GOOGLE_CLIENT_ID`, `VITE_ONEDRIVE_CLIENT_ID`, `VITE_DROPBOX_CLIENT_ID` for the build). A service without an ID shows as "not set up yet". Google Drive and Dropbox are registered and their IDs are already in `config.ts`; OneDrive is not registered yet. Google's consent screen is in *Testing*, so only listed test users can sign in until it is published. The sign-in return address is the app's own page: `https://kashihashi95.github.io/flowboard/` (add `http://localhost:5173/` for `npm run dev`).

- **Google Drive** (Google Cloud console): create a project, turn on the Google Drive API, set up the OAuth consent screen (scope `.../auth/drive.file` only), then create an OAuth client ID of type *Web application* with the page above as both an authorized JavaScript origin (`https://kashihashi95.github.io`) and an authorized redirect URI. Until the consent screen is published, only listed test users can sign in.
- **OneDrive** (Microsoft Entra admin center → App registrations): new registration named *Flowboard*, supported accounts *any organizational directory and personal Microsoft accounts*, redirect URI of platform type **Single-page application** set to the page above. API permissions (delegated): `Files.ReadWrite.AppFolder`, `offline_access`, `User.Read`. The app ID is the *Application (client) ID*.
- **Dropbox** (App Console): create an app with *Scoped access* and *App folder* access, named Flowboard. Under Permissions tick `files.content.read`, `files.content.write` and `account_info.read`. Add the page above as a redirect URI and leave *Allow public clients (Implicit Grant & PKCE)* on. The app ID is the *App key*. Until production approval, up to 500 people can connect.

