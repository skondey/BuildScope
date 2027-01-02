# BuildScope landing and account UX

## Design purpose

Help a homeowner or building professional understand BuildScope, choose a starting point, create an account, and manage their private project workspace. The message is **Know your build. Before you build.** The product supports uploaded drawings or simple answers, local-price discovery, explicit assumptions, optional furnishing and saved estimates.

The landing page is a product introduction. It must not promise that a price is a supplier quote, that every country has verified coverage, or that incomplete plans reveal all required quantities. This prototype demonstrates intended product journeys rather than an operational pricing service.

## Revision 2: established retailers and two account types

The owner requested country-specific pricing from established construction stores, complete personal profiles for administrators and regular users, and a more realistic landing page. This revision adds an interactive retailer-source directory, profile-image upload/removal, separate regular/admin preview identities and an operations console. The broader product requirements are now in revision 3 of `BUILD_PROMPT.md`.

Retailer examples are source-discovery candidates, not partners, enabled APIs, live price feeds or independently verified prices. The preview never fetches live prices and never assigns synthetic sample rates to those retailers. The top **Preview role** selector is a design-review control only. It must not be shipped as a mechanism to gain production permissions.

## Retailer discovery workflow

Place a country/territory and optional city/postal-code selector near the top of the landing page. Explain that the product prioritizes familiar construction retailers and suitable local merchants. The preview shows a source directory; the production action should carry the location into project onboarding and price research, preserving the distinction between project location and account contact details.

Initial directory examples:

| Project country | Retailer candidates | Official reference |
| --- | --- | --- |
| USA | The Home Depot, Lowe’s | [Home Depot local-store price guidance](https://www.homedepot.com/c/price-match-and-price-check), [Lowe’s building supplies](https://www.lowes.com/c/building-supplies) |
| United Kingdom | B&Q | [B&Q building supplies](https://www.diy.com/departments/building-supplies/DIY762928.cat) |
| France | Leroy Merlin | [Leroy Merlin materials](https://www.leroymerlin.fr/produits/materiaux/) |
| Germany | HORNBACH | [HORNBACH building materials](https://www.hornbach.de/c/baustoffe/S594/) |
| Ghana | K. Ofori | [Official supplier website](https://koforiltd.com/) |

Use the selected national storefront and seller; an international brand is not one global price list. Ask for local store/branch or service-area context where needed. Capture SKU/specification, compatible unit/pack, price, currency, source URL, price/retrieval dates, tax/VAT, stock if evidenced, pickup/delivery basis and promotional/bulk eligibility. Home Depot’s documented selected-store pricing is one reason location matters.

Only use lawful permitted access. Integrate a verified authorized feed/API when available, or permitted public product evidence discovered with Brave. A blocked, login-only, quote-only or unpriced listing stays unresolved. Never bypass access controls, invent an API, display fake source timestamps or apply a retailer’s price from another country silently. Respect source and search-provider storage rights.

When a country has no curated entry, show the discovery gap and search for reputable local construction merchants in production. A missing catalog is not a reason to require a user spreadsheet as the default path. Keep manual/CSV input optional and label any non-retailer fallback separately.

## Administrator and regular-user experience

Both types have their own profile picture/initials fallback, name, optional company/profession, contact numbers, international address, email/security, preferences and data/account controls. The demo keeps the two personas separate in memory. Account profession does not control privileged access. Photo preview accepts PNG/JPEG/WebP up to 4 MB; production must validate actual content and decoded dimensions server-side, use safe private storage, remove unnecessary metadata, and handle failed uploads/replacements/deletion without losing the last valid avatar. See [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

Regular users manage their own authorized projects and account. Administrators have separately authorized Overview, Users & access, Retailer sources, Price review and Audit trail routes, plus their own personal account settings. Operational access does not imply permission to inspect every private drawing or supplier quote. Never expose passwords, recovery tokens or unmasked service keys to an administrator.

Production admin operations include controlled account status/access changes, retailer-domain/service-region and authorized-access configuration, provider health, shared public price-review decisions and audit review. Require suitable reauthentication/MFA for privileged actions, record redacted audit metadata, and protect the last active administrator. Deny by default and validate permissions at the server on each resource/action; follow [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). UI hiding and the prototype’s client guards are not production access control.

Add `/admin`, `/admin/users`, `/admin/sources`, `/admin/prices` and `/admin/audit` to the route map. Apply server-enforced object/workspace boundaries to each operation. Shared-price approval must keep source evidence, dates and review scope; a reviewer’s click alone does not establish that an amount is a valid current market price. Personal quotes/CSV rates stay private unless shared with permission and appropriate rights.

The admin console’s accounts and price observations are synthetic fixtures. The audit view records actual interactions in this preview session only; it is not a durable or tamper-resistant production log. No actual users, provider settings or prices are changed.

Additional acceptance criteria: verify country/store/specification separation; no implied retailer partnership; no invented missing prices; regular users cannot reach privileged APIs by changing profile/profession, request body or route; privileged decisions produce authorized durable audit events; own-profile image/contact updates work for both roles; the final admin cannot accidentally be removed; and mobile navigation provides a path from an admin’s personal profile back to operations.

## Visual direction

Use a warm, restrained architectural style: cream canvas, clear navy typography, teal actions, generous spacing and one prominent residence image. Retain the selected BuildScope identity. Avoid fake customer logos, invented testimonials, unsupported accuracy percentages or fictional supplier counts.

| Token | Value |
| --- | --- |
| Primary ink/navy | `#142D42` |
| Action teal | `#087F75` |
| Brand accent teal | `#16A394` |
| Canvas | `#F7F6F1` |
| Account canvas | `#F3F6F5` |
| Surface | `#FFFFFF` |
| Secondary text | `#5C6D76` |
| Border | `#DCE4E3` |
| Soft mint | `#E9F4EF` |
| Warning text | `#825110` |
| Destructive text | `#A43333` |
| Body font | Existing project sans-serif; prototype uses local system fonts with Inter preference |
| Corners | 8 px controls, 12 px panels, 18 px hero |
| Spacing scale | 4, 8, 12, 16, 20, 24, 28, 36, 48, 70, 88 px |
| Content width | 1240 px normal maximum, 1360 px on large displays |

Desktop hero typography is about 64 px; mobile is about 49 px with deliberate wrapping. Account page titles use 34/29 px. Body is 14–16 px; editable mobile controls use at least 16 px. Use tabular figures for money. Preserve readable contrast; the brighter brand teal is not the default small-text or button background color.

## Landing page sections

1. Navigation: logo/home, How it works, Why BuildScope, FAQs, Contact, Log in, Start an estimate. Signed-in navigation offers My projects and the account avatar. Mobile offers login/avatar and a labeled expandable menu, with the main start action retained in the hero.
2. Hero: headline, short product explanation, Start your estimate, Explore a sample, and drawing-optional reassurance. The residence is an illustrative generated concept; the overlay explains a material breakdown without inventing live quote data.
3. Audience strip: homeowners, building professionals, developers. These are audiences, not customer endorsements.
4. Three steps: Describe, Discover, Refine. Explain country selection, simple questions/drawings, material quantities, local-price evidence, optional furnishing and saved revisions.
5. Product preview: a reviewable materials table. Every sample rate is explicitly synthetic. Show selected-material subtotal rather than implying a complete home can be built for the illustrated number.
6. Starting paths: I have drawings / I have an idea. Use the same project schema with guided and advanced views in production. Selecting a path should carry the choice into onboarding; the prototype explains the paths and lets the intake form select them independently.
7. FAQs: drawing requirements, price provenance, furnishing, saving and estimate limitations.
8. Closing CTA and footer: new project/account entry, contact, privacy, terms, account access. Supply actual legal documents and support details before launch.

## Account information architecture

| Route | Purpose |
| --- | --- |
| `/` | Public landing |
| `/login`, `/signup` | Authentication and registration |
| `/verify-email` | Address verification |
| `/forgot-password`, `/reset-password` | Recovery request and token-based reset |
| `/projects`, `/projects/new` | Private dashboard and onboarding |
| `/settings/profile` | Name, optional company, user role |
| `/settings/contact` | Optional phone, address, city, region and country/territory |
| `/settings/security` | Email, password, recovery and sessions |
| `/settings/preferences` | New-project currency, units and optional communications |
| `/settings/data` | Data export, deletion and privacy support |
| `/contact` | Public support form or equivalent accessible dialog |

Use actual routable pages in production, support refresh/deep links and browser back/forward, and preserve validated internal return paths after login. The standalone prototype switches views in one file for review only.

## Profile and contact behavior

Profile fields: first name, last name, role, optional organization. Use validated server updates and clear saved/error states. A role such as Architect or Engineer describes the user; it grants no professional approval authority. The prototype avatar uses initials. If photo upload is added, validate content, size and storage access and provide removal/fallback.

Contact fields are optional unless a real business requirement explains otherwise. Store phone numbers without assuming all countries have identical lengths. International address structure should adapt rather than force a US-style state/ZIP combination. Do not publish contact information, share it between users or add it to exports without explicit user choice.

Account country is a contact/default preference. Changing it must not change existing project locations, price evidence, tax settings or estimate revisions. Production country/territory options should come from a maintained dataset; the prototype contains 249 ISO entries for demonstration.

## Authentication and account security

Use a maintained auth library/provider appropriate to the existing stack. Enforce authenticated server operations and resource ownership independently of the client. Do not use the prototype's `signed` flag or in-memory identity for production. Keep credentials and sensitive tokens out of URLs, client logs and browser localStorage.

Registration must create a real account and follow the configured verification policy. Login/recovery errors must not unnecessarily reveal whether an address exists. Support password managers, paste, autofill and show/hide password. Avoid sending unrelated user profile data to AI providers during account operations.

Email-change flow: require current authentication and appropriate recent reauthentication, validate the requested address, send a verification flow, and retain the existing address until the new address is verified. Handle duplicates, expired tokens, resend limits, cancellation and failure without orphaning the account. Notify the appropriate addresses according to the security policy. The prototype shows a pending change only and sends nothing.

Password-change flow: use the provider's policy and secure API, appropriate current-password/reauthentication checks, confirmation, useful inline errors, and truthful success. Recovery tokens must be limited, expiring and single use. Consider session invalidation or user-controlled sign-out of other sessions according to the provider. The prototype's 12-character check is an illustrative form rule, not the completed production policy.

Session information must represent real active sessions when supported. Reauthenticate sensitive actions and apply appropriate rate limits/CSRF protections for the selected architecture. Support provider-managed MFA if part of the selected product scope; do not display an enabled security capability unless implemented.

## Preferences and saving

Currency and unit preferences affect new projects or display defaults only. Existing estimate arithmetic, currencies and source prices must not be silently converted. Optional marketing updates are off by default. Separate marketing consent from necessary security/service notifications and record consent changes accurately.

For deliberate Save actions, show Saving… followed by Saved only after server acknowledgment. On failure keep entered values, announce the error and offer retry. Prevent duplicate submissions. Track unsaved changes when navigating away. Use version checks or conflict handling so another session cannot silently overwrite edits. Existing projects remain private and server-backed across devices.

## Contact/support flow

Fields: name, reply email, topic, message. Production needs a real destination, delivery service, abuse protection, validation, rate limits and a documented retention policy. Do not include private drawings automatically. Send no message without the user submitting the form. Show a receipt only after the delivery/service accepts it; preserve input on error and explain retry behavior. Never invent a support email or reference number.

The prototype submits nothing and explicitly confirms that no message was sent. Its privacy/terms dialogs are design notes, not finished legal policies.

## Data controls and deletion

Production data export should require authorization, include the declared account/project scope, and avoid credentials, session tokens, unrelated users and confidential shared data. A large export may need a private expiring download and progress/status feedback.

Account deletion requires a deliberate confirmation and appropriate recent authentication. Explain which projects/files/revisions are deleted, what is retained and why, and what happens to shared ownership where relevant. Handle asynchronous deletion truthfully; do not claim backups disappear instantly. The prototype only resets in-memory demo identity and drafts.

## Responsive and accessible behavior

At desktop widths, account settings have a 236 px left navigation and flexible content panel. Below 760 px, switch to one-column forms and an accessible horizontal settings strip; all sections remain reachable by touch and keyboard. Consider a full settings selector/menu if usability testing finds the horizontal strip unclear.

Verify 320, 390, 768, 1024 and 1440 px widths plus 200% zoom. Keep 44 px touch targets, visible focus, associated field errors, semantic landmarks, accessible headings, a skip link, and reduced-motion support. Dialogs must trap focus and restore it to their trigger; in production, avoid losing focus/selection on form save. Make dynamic save/error states screen-reader accessible without excessive announcements.

The prototype passes basic interaction/no-page-overflow checks; this is not a WCAG certification. Run meaningful keyboard and screen-reader checks, contrast checks and automated accessibility tests on the actual production components.

## Acceptance criteria for implementation

- New users can register/verify, log in, create a private project, log out, and resume it from another device.
- Profile and contact changes persist on the server and cannot be modified/read by another user's direct requests.
- Email stays unchanged until the new address is verified; failed or expired verification leaves the account recoverable.
- Password changes and recovery operate through the auth provider, handle mismatch/expired-token cases, and do not expose/store plaintext credentials in application state or logs.
- Preferences do not silently change existing project calculations, units or locations.
- Support delivery has accurate success/failure states and a real configured destination. No preview-only acknowledgment is shipped as actual delivery.
- Export and account deletion are authorized, scoped, deliberate and truthful about status/retention.
- Drawings and no-drawings onboarding remain available, with advanced forms preserved; the landing redesign must not regress the estimator.
- No invented live prices, testimonials, availability counts, accuracy claims or customer logos appear in production.
- Responsive, accessibility and failure states are tested; required repository checks pass and the PR documents any external configuration still needed.

## Delivery boundaries

This package is an isolated design deliverable. Integrate into the actual BuildScope repository, follow its AGENTS.md ownership/review rules, preserve unrelated modifications, create a feature branch, run required validation and create/update a pull request. Do not publish or replace another product simply because this standalone HTML exists.

Reuse the design direction and behavior rather than copying its monolithic demo script into production. Authentication, email, support, saving and estimate providers require real implementations and explicit setup documentation. The full estimator requirements remain in `BUILD_PROMPT.md`.
