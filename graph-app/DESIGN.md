# OpenLTM graph app: design

The app should be readable at a glance. Color means something, areas separate by fill, and motion shows where you went.

## Colors

Six dark themes live in `app/globals.css`. Each one sets the same tokens, so components never name a color themselves.

| Token | Use |
|-------|-----|
| `--bg-primary` | The page |
| `--bg-secondary` | Raised areas: the menu, the side panel, project circles on the map |
| `--bg-tertiary` | Selected items, buttons, hover |
| `--border` | A thin line between two areas, only where fill is not enough |
| `--text-primary` | Text people read |
| `--text-muted` | Labels and secondary facts, at least 4.5:1 on every surface |
| `--accent` | The selected link, focus, an active choice |

Memory kinds take their color from `lib/nodeColors.ts`. Always show the color as a dot next to the name, so color is never the only signal.

## Layout

- One menu, on the left. On narrow screens it is a row on top.
- The pages of a project are tabs above its content, not a second menu.
- Details open in a side panel on the right (`components/Sidebar.tsx`) with the same content on every screen.
- Screens other than the map are built from `components/Page.tsx`: one column, sections with a plain heading, and rows in a raised panel.
- Everyday controls are visible. Less common ones sit behind one button.

## Map

- Every project is a circle that holds its memories. Memories without a project sit in "Every project".
- Positions come from `lib/mapLayout.ts` and are computed once per data set, so the map does not drift.
- Links are curved and visible. Project membership is not drawn as a link, because the circle shows it.
- Only the most important memories show their name from far away. More names appear when you zoom in, hover, select or filter, and names never cover each other unless you point at one.
- Selecting a memory glides to it, fades everything unrelated and explains each link in words from `lib/relationWords.ts`.

## Type and motion

- One typeface, Plus Jakarta Sans. Body text is 14 px, and nothing is below 12 px.
- Sentence case. No all-caps labels.
- Motion takes 150 to 600 ms and follows an action. Nothing moves on its own, and `prefers-reduced-motion` turns it off.

## Wording

- A control says what it does, and only exists when it does it. No setting without an effect, and no message for something that did not happen.
- Say what the user gets ("Clean up"), not the name of the part that does it ("Run Janitor").
- A failed load or save is reported where it happened. It never looks like an empty list.

## Avoid

- Dashed boxes, glows, blur and drop shadows as decoration.
- Muted text for something the user has to read.
- Internal words in the interface, such as "node" or "sub-shell".
