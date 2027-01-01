# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Frontend uses pnpm, React, TypeScript, Vite and Tailwind CSS, with three.js and React Three Fiber for the home page's 3D desk. The compiled frontend is embedded into a Go binary. The backend uses Go and SQLite.

## Users

- Confirmed: the owner/developer uses the project to build and test personal experiments and tools.
- Visitors use the published pages directly, without an account and without needing to understand the implementation or the other features.

## Product Purpose

Flight showcases personal self-study projects and hands-on exercises. Visitors can explore programming and music theory through independent interactive pages. Success means a learning project is understandable on its own and lets visitors test an idea directly.

## Positioning

The product is a personal learning showcase. Independent projects share a lightweight host, deployment model and visual family while owning their domain logic.

## Operating Context

Development happens locally with a pnpm frontend and a Go backend. Production is a single Go process serving embedded frontend assets and optional feature APIs. Runtime writable data, including SQLite and future durable files, lives below the configurable `FLIGHT_DATA_DIR` so Docker and Kubernetes can mount one volume.

## Capabilities and Constraints

- The home page is a 3D desk by a window. Everything on it can be played with, and five objects carry a Flight sticker, the one way from the desk into a work: a MIDI keyboard (music theory), a notebook (GORM/sqlc), a handheld console (Pixel Gym), a crate of vegetables (Stardew helper) and a globe (Trips). The sticker book lists the same works on a flat page; it opens over the desk, and replaces it on devices without WebGL 2. Models are built in code and sounds are synthesized in the browser. The desk's light and the view outside the window follow the visitor's local time of day; a control on the page fixes them to day, dusk or night instead, remembered in that browser until it is set back to automatic.
- `/music-theory` is a course of six chapters with five short lessons each, from the keys of a piano to chord progressions, with an on-screen piano that plays by mouse, touch or computer keys. `/music-theory/lab` is a free lab for notes, scales and triads. It supports Chinese and English.
- `/gorm-vs-sqlc` offers five browser simulations with editable inputs, SQL previews, reset controls and official references. It uses simplified PostgreSQL examples and supports Chinese and English.
- `/fitness` is the owner-only pixel-style fitness log: workouts earn one coin per accumulated 30 minutes, coins buy ice cream (5) or grilled sausage (7), and eaten rewards stay greyed out in the inventory. It is listed on the home page; visitors who are not signed in see the owner login.
- `/stardew` is a Stardew Valley companion for a Community Center playthrough, built for phones and tablets: bundle items by room with how to get them and a season filter, a search over bundle items by name, full pinyin or pinyin initials that says plainly when no bundle needs something, a nested todo list whose tasks can be given to one of four color-coded co-op players (each browser remembers which player it shows), a quick-reference wiki read against the save's date and progress (what is shut today and tomorrow, the travelling cart, the next festival, birthdays coming up with loved gifts, season-only bundle items still missing; errands by what you need with today's status; villagers by next birthday with gifts, whereabouts and friendship perks; what to do with an item and which bundles still want it; money routes and goals that become a task tree in one tap; one search over all of it, with a link to the full wiki for the rest), a copy-paste clipboard, a 28-day season calendar with notes, festivals and birthdays that stays in reach on every tab (pinned on tablets; on phones it shrinks to one line with today's date and the next note once the page scrolls, and drops back down on a tap), the current game date, an interactive Standard Farm map with four seasonal layouts, tile coordinates relative to the farmhouse, sprinkler and keg placement guides, indoor coop and barn equipment rows, outdoor processing stations and labeled storage with a seven-chest workbench, zoom and touch navigation, and a crop planner (harvests and net profit per tile from a planting day, best seed purchase for a budget and tile count). Anyone can read it; the owner password unlocks editing. An AI agent (Claude, ChatGPT) can be connected to the same save as an MCP server with its own access token: it reads the date, the tasks, the calendar notes and what each bundle still needs, looks up how to get a bundle item, and can add tasks with nested subtasks, rename, complete, assign or delete tasks, tick bundle items by their Chinese name and set the date, so the owner can say what they did or ask for a plan in a chat. The page fetches the save again whenever it is returned to, so such changes show without a reload. Game data is Chinese-only and bundled with the frontend; the bundle list is mirrored in the backend for the agent. On the home desk it is the crate of voxel vegetables; the sticker on its lid opens it.
- `/trips` has two modules, guides and tools. A guide is one of the owner's trips: `/trips/<id>` is its itinerary, built for a phone in the hand during the trip. Every time on it has one of three strengths, drawn differently: a departure or booked slot that cannot move is a terracotta ticket; a time the owner means to keep is a plain card with a clock time; a free stretch between them lists what to do with rough lengths only, in an order that can change. The page reads the clock in the trip's time zone: it counts down to the next ticket, opens on today, marks where the day has got to and dims what is over. Each day opens with a map drawn from OpenStreetMap coordinates in the page's own style, at two distances: the whole day with its long moves and how long each takes, and a close-up of the crowded part with every place to eat and see in walking order; times that cannot move are flagged on it, and tapping a place leads to its line in the day. Places can be copied for a taxi app or opened in a map app; a last tab holds bookings, what to buy on the spot, what to confirm and what to pack. The guides are frontend-only: nothing is stored, and the content is Chinese-only and bundled. On the home desk it is an illuminated globe with a boarding pass tucked under its base: the globe marks the newest trip with a pin and a route, a drag up close spins it, a tap switches the light inside (on by default at night), and the sticker on the pass opens the page. A new trip is added to the globe and the pass by hand, in `content/journeys.ts` of the home feature.
- `/trips/tools/departure` is the first trips tool: an owner-only calculator, built for a phone, that works backwards from a time that cannot move to when to leave home. The owner picks where to (Shuangliu or Tianfu airport, to fly or to pick someone up; the drive to Mianyang; a high-speed train from Shuangliu or from Chengdu East) and enters the take-off, landing, train or arrival time; the page shows when to be at the airport or station and when to leave. A leg with a choice of transport (taxi or metro) switches in place. Any duration can be changed for one use, such as a taxi in the rush hour; a reload forgets that, unless the owner saves it as the new default. This repository is public, so a duration that depends on where home is never appears in source: it is `null` in the plan data, the owner fills it in once on the page, and the server keeps it in SQLite and serves it to the owner session only. Everyone else sees the password form. Plan structure and labels are Chinese-only and bundled; a new destination is one more entry in `data/departurePlans.ts` of the trips feature.
- `/llm-api-tester` checks what an LLM API really supports by running a set of capability tests against a model. Visitors test temporary models that are never saved, within limits on models, tests and time per run; the owner can save providers and models. It is deliberately not linked from the home page.

- Features are independent vertical slices and may be frontend-only.
- A feature that needs a backend owns its API, domain rules and persistence adapter.
- SQLite is the only supported database.
- The frontend and backend communicate through explicit JSON contracts.
- The project should remain a modular monolith; microservices and public Go packages are out of scope.
- There are two roles: visitors, who need no account, and the owner, who signs in with one password. Music theory, GORM/sqlc and the trip guides are fully public; the Stardew helper is public to read and owner-only to edit; Pixel Gym and the departure calculator are owner-only. Owner-only works carry a lock on their sticker or ask for the password.

## Brand Commitments

The Flight sticker, a white paper plane on a round terracotta sticker, is the mark of the site and the entrance to every work. Colors, type and the named design rules are in [DESIGN.md](DESIGN.md). Independent features share a closely related design language; Pixel Gym and the Stardew helper keep looks of their own.

## Evidence on Hand

The site is live at <https://www.hitnrun.cn>. The README shows the desk and every work in recorded clips and screenshots (`docs/readme/`), with sample data for Pixel Gym and the Stardew helper; they do not update by themselves. There are no usage figures or testimonials. Pages must not invent testimonials, metrics, logos or product claims.

## Product Principles

1. Keep unrelated domain logic separate.
2. Start with the smallest feature shape that earns a seam.
3. Prefer useful, legible interactions over ornamental complexity.
4. Share visual language and accessible primitives without forcing identical layouts.
5. Keep deployment and runtime persistence boring and observable.

## Accessibility & Inclusion

No product-specific accessibility requirement has been provided. The frontend baseline is semantic HTML, keyboard access, visible focus, WCAG AA contrast and explicit loading, empty and error states.
