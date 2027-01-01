# BuildScope landing page and account design

Open `index.html` in a modern browser. Keep the two PNG assets beside it. No installation is needed. Choose **Log in → Explore demo workspace** without entering credentials, then select the initials/avatar button to open account settings.

The public landing page includes a generated architectural hero, a three-step explanation, a sample materials breakdown, drawing/no-drawing starting paths, FAQs, contact flow and account entry. The signed-in preview includes projects, personal profile, contact details, email/password, preferences and account data controls.

Revision 2 adds a country-specific retailer directory (including Home Depot/Lowe’s USA, selected European retailers and a Ghana supplier), profile-picture upload/removal, and separate administrator screens. Use the top **Preview role** selector to explore the Administrator persona and its own profile. That selector is a design-review control, not a production permission mechanism. Retailers are examples to research, not connected feeds or declared partners.

This is a design handoff, not a production application. All identity, contact, security and estimate actions are simulated. State is held in memory and resets on reload. No form is submitted, no password is stored and no supplier search or document analysis takes place. Never enter real passwords or confidential information.

## Instruction to the coding agent

> Implement the BuildScope landing page and account-management experience in `DESIGN-HANDOFF.md`, using `index.html` and `screens/` as visual/interaction references. Read the repository AGENTS.md and inspect the existing app before editing. Use `BUILD_PROMPT.md` for the broader estimator requirements, especially both starting paths, Claude/Brave, Ghana-first validation and worldwide selection. Preserve existing estimator workflows and unrelated work. Implement real authentication, private server-backed saved projects, profile/contact updates, verified email changes, password/recovery flows, logout and appropriate account data controls using the existing stack and maintained libraries. Do not ship simulated login, in-memory profile saving, fake support delivery, fabricated prices or placeholder legal policies as production functionality. Keep the warm neutral canvas, navy/teal branding, accessible forms and responsive layouts. Run required checks and deliver a feature branch and reviewable PR with precise integration limitations.

## Package

- `index.html`: clickable responsive design.
- `enhancements.css` and `enhancements.js`: retailer, photo and administrator design extensions.
- `DESIGN-HANDOFF.md`: implementation requirements, states, routes, account contracts and acceptance criteria.
- `BUILD_PROMPT.md`: revised full estimator prompt, retained as product context.
- `buildscope-logo.png`: selected logo concept.
- `hero-residence.png`: generated illustrative architecture hero.
- `ASSETS.md`: image provenance, generation prompt and intended use.
- `screens/`: desktop/mobile visual references.
- `PROTOTYPE_CHECKS.txt`: checks run on this prototype only.
- `RETAILER_ADMIN_CHECKS.txt`: additional country, avatar, role and admin-console interaction checks.

No application repository code was modified for this standalone design package. The project repository inspected in the session contains a separate geospatial application and pre-existing uncommitted work, so this handoff is isolated from it.
