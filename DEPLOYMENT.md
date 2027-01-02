# Deploying BuildScope (Supabase + Vercel)

BuildScope is a static single-page app. Supabase provides authentication, the Postgres database and private file storage. The browser holds only the **public** key. Row Level Security in the database is what keeps one user's data away from another.

## 1. Create the database

1. In the Supabase dashboard open **SQL Editor > New query**.
2. Paste the whole of `supabase/migrations/20250101000000_initial_schema.sql` and run it. Then run `supabase/migrations/20250102000000_any_currency.sql` in a new query (allows every currency and country, not just a few). Run them in this order, once each.
3. Open **Database > Tables** and confirm `projects`, `estimate_revisions`, `price_records` and `project_documents` each show **RLS enabled**.
4. Open **Storage** and confirm the `drawings` bucket exists and is **not public**.

Alternative with the CLI: `npx supabase login`, `npx supabase init`, `npx supabase link --project-ref <ref>`, copy the migration into the generated `supabase/migrations/`, then `npx supabase db push`.

The same file is tested in CI-style runs by `src/db/rls.test.ts` (user A cannot read, change or delete user B's rows or files).

## 2. Configure Supabase Auth

Dashboard > **Authentication**:

| Setting | Value |
| --- | --- |
| Providers > Email | Enabled, **Confirm email ON** |
| Secure email change / secure password change | ON |
| Minimum password length | **12** (matches the app) |
| Leaked password protection | ON (needs the Pro plan) |
| URL Configuration > Site URL | Your production URL, for example `https://app.example.com` |
| URL Configuration > Redirect URLs | The production URL. Add `http://localhost:5173` only for local development, and remove it afterwards |
| SMTP | Set up your own SMTP provider. The built-in sender is rate limited and only for testing |
| Rate limits | Keep the defaults or lower them |
| Sessions | Keep refresh token rotation ON. Consider a session time limit |

Email templates: keep the `{{ .ConfirmationURL }}` links. The app uses the PKCE flow.

### 2a. Get verification emails into the inbox

Whether an email lands in the inbox is decided by the receiving mail service, mostly from your sending domain. No app code can guarantee it. These steps are what makes the difference:

1. **Send from your own domain.** Use an email provider that lets you verify a domain (your Hostinger mailbox also works). Avoid a free Gmail, Yahoo or Outlook address as the sender.
2. **Add the DNS records** your provider shows for that domain: **SPF** (one record only) and **DKIM**. Then add a **DMARC** TXT record at `_dmarc` with the value `v=DMARC1; p=none`.
3. **Check them:** `node scripts/check-email-dns.mjs yourdomain.com <dkim-selector>`. The selector is the part before `._domainkey` in the DKIM record. Every line should say OK. DNS changes can take a few hours.
4. **Connect it:** Supabase > Authentication > SMTP Settings > enable custom SMTP. Sender name `BuildScope`, sender address on the same domain, for example `hello@yourdomain.com`. Type the SMTP password only into Supabase.
5. **Use the calm, short templates:** Supabase > Authentication > Email Templates.
   - Confirm signup: subject `Confirm your email for BuildScope`, body from `supabase/templates/confirm-signup.html`.
   - Reset password: subject `Reset your BuildScope password`, body from `supabase/templates/reset-password.html`.
6. **Turn off click and open tracking** at the email provider. It rewrites the links, which can break them and looks suspicious to spam filters.
7. **Test** with a new Gmail and a new Outlook address. In Gmail open the message > Show original: SPF, DKIM and DMARC should all say PASS. If it still lands in spam, mark it "not spam". A new domain needs a little time to earn trust.

## 2b. Create the admin account

1. In the SQL Editor run `supabase/migrations/20250105000000_admin_accounts.sql` once, after the other migrations.
2. Sign up in the app with the address that should be the admin, and open the verification email.
3. In the SQL Editor paste `supabase/admin/make-first-admin.sql`, replace `you@example.com` with that address, and run it.
4. Reload the app. An **Admin** button appears on the projects page (address: `/admin`).

Everyone else who signs up is a normal user. Admins see names, emails, verification status and project counts, can resend a verification email, and can add or remove other admins. They cannot open other people's projects. The database checks this on every request, so changing the page in a browser gives no access.

## 2c. Account settings, profile pictures, sessions, retailer sources and price review
1. In the SQL Editor run these once, in order, after the admin migration: `supabase/migrations/20250106000000_account_profiles.sql`, then `supabase/migrations/20250107000000_sessions_sources_reviews.sql`.
   - `profiles`: optional personal, contact and preference details, owner-only. A private `avatars` bucket (JPEG or WebP, 4 MB).
   - `delete_my_account()`, the admin audit trail, `list_my_sessions()` and `revoke_my_session()`.
   - `retailer_sources`: the public directory, seeded with the six starting examples. Admins manage it at `/admin/sources`.
   - `price_reviews`: admin decisions on the shared price list, at `/admin/prices`.
2. Deploy the `process-avatar` function with the other two (step "Online features" below, `scripts\deploy-functions.ps1`). Without it, profile pictures cannot be saved, and the page says so.
3. In Supabase Auth settings keep **Secure email change** switched on, so a new address must be confirmed before it replaces the old one. Add your site URL to the allowed redirect URLs (already needed for sign-up emails).
4. Optional: set `VITE_SUPPORT_EMAIL` to show a support address on the landing page. Leave it empty and no contact address is shown. There is no contact form, because a form needs a real delivery service.
Account deletion needs a password sign-in within the last five minutes. The database checks the `amr` claim of the access token, so a session that was only refreshed cannot delete an account. Session listing reads the `session_id` claim and the `auth.sessions` table. These were tested against Postgres with stand-ins for `auth.jwt()` and `auth.sessions`, not against a live project. Try them once on yours.
## 3. Get the two public values

Dashboard > **Project Settings > API**:

- **Project URL**: `https://<ref>.supabase.co`
- **Publishable (anon) key**

Never use the `service_role` / secret key in this app. The app refuses to start if it finds one, and `npm run check:secrets` fails the build if one reaches the output.

## 4. Run locally

```sh
copy .env.example .env.local   # then fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

With both values empty and `VITE_APP_MODE=demo`, development uses a simulated sign-in and in-memory storage. That mode is ignored in production builds.

## 5. Deploy on Vercel

1. Push the repository to GitHub and import it in Vercel (framework: Vite).
2. Add environment variables for **Production**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Nothing else is needed.
3. Deploy, then add your custom domain and set it as the Supabase **Site URL** and redirect URL (step 2).
4. `vercel.json` already applies the security headers and the single-page-app rewrite.

Other hosts (Netlify, Cloudflare Pages, nginx) need the same response headers from `vercel.json` and a fallback to `index.html`.

Check headers locally before deploying: `npm run build` then `node scripts/preview-secure.mjs dist`.

### 5a. Deploy on Vercel from your computer (no GitHub, no domain needed)

Vercel gives every project a free `https://<name>.vercel.app` address with HTTPS.

```powershell
cd G:\PROJECTS\BuildScope
npx vercel login
npx vercel link
npx vercel env add VITE_SUPABASE_URL production
npx vercel env add VITE_SUPABASE_ANON_KEY production
npx vercel --prod
```

- `vercel link`: accept the defaults, create a new project (suggested name `buildscope`). Vercel detects Vite and `vercel.json` supplies the headers and routing.
- `vercel env add`: paste the same public values you use in `.env.local` when prompted. Vercel builds the app itself, so the values must exist in Vercel, not only on your computer.
- The last command prints your live address. Use it in the next step.

Then in Supabase > Authentication > URL Configuration set **Site URL** to that `https://<name>.vercel.app` address and add it to **Redirect URLs**. Keep `http://localhost:5173` in the list while you develop. Without this, confirmation and reset links go to the wrong place.

Later, connect the GitHub repository in the Vercel dashboard (Project > Settings > Git) so every push deploys automatically.

## 5b. Deploy on Hostinger instead

Works on Hostinger web hosting (Premium, Business, Cloud) because the app is static files. Hostinger does not read `vercel.json`, so the build includes `public/.htaccess`, which does the HTTPS redirect, the single-page-app routing and the same security headers.

1. Create `.env.production.local` in the project folder with your two public values:
   ```
   VITE_SUPABASE_URL=https://<ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<publishable key>
   ```
   These are baked in when you build. Changing them later means building and uploading again. The file is git-ignored.
2. Run `npm ci`, then `npm run validate`. It builds into `dist/` and checks the output for secret keys.
3. In hPanel open **Websites > your domain > File Manager > public_html**. Delete the default placeholder `index.php` if present.
4. Upload the **contents** of `dist/` (not the folder itself): `index.html`, `assets/`, `favicon.svg`, `sample-prices.csv` and the hidden `.htaccess`. In File Manager enable **Show hidden files** to confirm `.htaccess` arrived. Zip `dist`, upload, and extract if the hidden file is skipped by drag and drop.
5. In hPanel enable **SSL** (free Let's Encrypt) for the domain and turn on **Force HTTPS**.
6. In Supabase set **Site URL** and **Redirect URLs** to `https://yourdomain.com` (Authentication > URL Configuration).
7. Optional: use your Hostinger mailbox as Supabase SMTP (Authentication > SMTP) so confirmation and reset emails come from your domain.

Update later by rebuilding and re-uploading `dist/`. Hostinger VPS plans: serve `dist/` with nginx and copy the headers and the `try_files $uri /index.html;` rule from `vercel.json`.

Not tested on a live Hostinger account. After uploading, run the checklist below, and check that a hard refresh on `https://yourdomain.com/projects/anything` loads the app and that `curl -I https://yourdomain.com` shows `content-security-policy`. If the headers are missing, the plan's server may not allow `mod_headers` in `.htaccess`. Ask Hostinger support, or put Cloudflare in front and add the headers there.

## Online features: price search and plan reading

Two Supabase Edge Functions run on Supabase, never in the browser, so your API keys stay secret.

| Function | What it does | Uses |
| --- | --- | --- |
| `search-prices` | Searches the web for material prices in the project's country and keeps only prices it can prove from the page text | Brave Search + Claude (fast model) |
| `read-plan` | Reads an uploaded plan and suggests answers (floor area, floors, bedrooms, doors, windows, outer size). You confirm each one | Claude (stronger model) |

### One-time setup
1. In the Supabase SQL Editor run `supabase/migrations/20250103000000_ai_features.sql` (after the first two migrations). It adds the shared price cache and the daily usage limits.
2. Create `supabase/functions/.env` by copying `supabase/functions/.env.example`, then fill in `ANTHROPIC_API_KEY`, `BRAVE_API_KEY` and `ALLOWED_ORIGINS`. The file is git-ignored. Never paste these keys into chat, code, `.env.local` or Vercel.
3. Run `powershell -ExecutionPolicy Bypass -File scripts\deploy-functions.ps1`. It signs in to Supabase, links your project, uploads the secrets and deploys the functions.
4. Run `node scripts\check-functions.mjs`. Each function should say "deployed, and refuses users who are not signed in".
5. When you deploy the website, add its address to `ALLOWED_ORIGINS` and run step 3 again.

### Costs and limits
- Each item needs one or two Brave searches and one small Claude call. A 50-item list is roughly 50 to 100 searches. Prices found are saved in a shared cache for 60 days (misses for 7 days), so later projects in the same country cost much less.
- Each plan reading is one Claude call with the whole file. Large PDFs cost more.
- Every user is limited per day (default 200 price lookups and 15 plan readings). Change the limits in `supabase/functions/.env`. Set a monthly spend limit in the Anthropic console as well.
- Brave's free plan allows about one search per second. The function waits between searches, so a long list takes a few minutes.

### How wrong answers are prevented
- **Where a price comes from:** (1) the shared cache; (2) shop and price pages found with Brave Search, read by Claude and checked by the server; (3) only if no page gives a price, an **AI estimate** for the country. An estimate is a range for how the item is normally sold (for example a 20-litre bucket), calibrated against the real prices found in the same country, then divided into a per-unit price by the server, not by the AI. Estimates are labelled "AI estimate, not verified" with their range, expire after 14 days, and always say to check with a local supplier.
- **Packs:** a price for a 20-litre bucket or a 4 m pipe length is only used when the pack size is written in the quote. The server then divides exactly. A bag price is never divided.
- **Prices:** the AI may only quote text that is really in the search results.
  The server rejects a price unless the quote is found in the result text, contains the number, shows the right currency and names a unit it can compare exactly. A per-bag price is never turned into a per-kilogram price. Everything else is "not found".
- **Plans:** only what is written or counted on the drawing is accepted, with its evidence. Sizes are never worked out by eye. Values out of range, unexplained or oddly typed are dropped.
- **Untrusted text:** web pages and drawings can contain instructions. They are treated as data, the AI has no tools, and its output is validated field by field.
- **Who can call:** a signed-in user only (the function checks the person, not only the public key). A plan can only be read by its owner. CORS allows only the addresses in `ALLOWED_ORIGINS`.
- **Honest labels:** web prices are marked "Web estimate, not verified" with the shop, the quote and a confidence level. They never replace a price you typed.

### Limits to know
- The search reads result snippets, not whole pages, so in many countries most items will be "not found". Ghana and other places with little online pricing will have the fewest hits. The price sheet and typed prices stay the reliable route, and the app remembers them.
- Plan reading works best on clear PDFs with written dimensions and schedules. A hand sketch or a photo without numbers gives little.
- I could not run either function against live Anthropic or Brave services while building this. They are tested with simulated responses. Use the checklist below on your first run.

### First live run checklist
- [ ] `node scripts\check-functions.mjs` passes.
- [ ] Prices step: "Search for N prices" finds some prices, each with a source link and quote that really contain the number.
- [ ] A price you typed is never replaced by a web price.
- [ ] Questions step with an uploaded PDF: "Read my plan" lists values with evidence. Check two against the drawing.
- [ ] A second project in the same country shows web prices instantly (from the shared cache).
## 6. Verify after the first deploy

- [ ] Sign up, open the confirmation email, log in.
- [ ] Wrong password and unknown email show the same message.
- [ ] Create a project, edit it, reload: it is still there. Open it in another browser after logging in: it resumes.
- [ ] Upload a PDF. In Storage the file sits under `<your-user-id>/<project-id>/`.
- [ ] A second account sees none of the first account's projects, and has no Admin button. Opening `/admin` shows it the normal projects page.
- [ ] Forgot password sends a link that works once, and a reused link says it expired.
- [ ] Supabase **Advisors > Security** shows no warnings for these tables.
- [ ] Response headers at your URL include `Content-Security-Policy` and `Strict-Transport-Security` (for example with `curl -I`).

## What is protected, and how

| Risk | Control |
| --- | --- |
| One user reading or changing another's data | RLS on every table and on storage, owner checks in the database, tested |
| Secret key shipped to browsers | Startup check, build-time scan, CI step |
| Cross-site scripting | Strict CSP with no inline script or style, React escaping, no `innerHTML` |
| Clickjacking, MIME sniffing, downgrade | `frame-ancestors 'none'`, `nosniff`, HSTS |
| Account enumeration | One login error message, neutral signup and recovery messages |
| Weak passwords | 12 character minimum in the app and in Supabase, leaked password check |
| Tampering with saved estimates | `estimate_revisions` allows insert and select only, and a trigger blocks updates |
| Lost updates from two tabs | `version` column with conflict prompt |
| Bad uploads | 25 MB cap and PDF/PNG/JPEG allow-list enforced by the bucket and the database, random storage names |
| Vulnerable dependencies | Pinned versions, `npm audit` in CI |

## Known limits

- **Session storage.** Supabase's browser client keeps the session token in `sessionStorage` (not `localStorage`), so users log in again in each new browser session. Any token kept in browser storage can be read by a script that runs on the page, which is why the CSP is strict. A server-side session (httpOnly cookie) would need a small backend, which is not part of this release.
- **Password recovery link** must be opened in the same browser that requested it.
- **No CAPTCHA.** Supabase rate limits apply. Add Cloudflare Turnstile or hCaptcha in Auth settings and the form if you see abuse.
- **Account deletion** is in Settings > Data & account. The browser removes the user's drawing files and picture first, then calls `delete_my_account()`. If the second step fails, files may already be gone. Backups keep copies until they expire.
- **Profile pictures.** The browser decodes the picture, crops it to a square and re-encodes it, which removes metadata. The process-avatar function then checks the file's structure on the server: real type from the bytes, declared size, nothing after the end of the image, no EXIF, XMP, comments or colour profile. It does not decode the pixels. Only that function can set the picture, and the checked copy is stored where users cannot write.
- **Ending a session** stops it from renewing at once. A page that already holds an access token can keep working for up to an hour.
- **Price review** covers prices that the online search stored in the shared list. An approval records that an admin compared the quote with its page. It is not a supplier quote. A rejected price is hidden from everyone until the server finds it again, and then it needs a new decision.
- **Admin actions do not ask for the password again.** The handoff asks for re-authentication or MFA on privileged changes. Only account deletion does so today.
- **Drawing analysis** is not connected. Uploaded files are stored privately, but no quantities are extracted until an extraction service is added (see `docs/architecture.md`).
- **Backups.** Use Supabase backups or point-in-time recovery on a paid plan, and remember that database and storage are backed up separately.
- This setup was tested against Postgres with the same migration and against the production build under the real headers. It has not been run against your live Supabase project.
