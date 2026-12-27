# Deploying BuildScope (Supabase + Vercel)

BuildScope is a static single-page app. Supabase provides authentication, the Postgres database and private file storage. The browser holds only the **public** key. Row Level Security in the database is what keeps one user's data away from another.

## 1. Create the database

1. In the Supabase dashboard open **SQL Editor > New query**.
2. Paste the whole of `supabase/migrations/20250101000000_initial_schema.sql` and run it.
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

Email templates: keep the default `{{ .ConfirmationURL }}` links. The app uses the PKCE flow.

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

## 6. Verify after the first deploy

- [ ] Sign up, open the confirmation email, log in.
- [ ] Wrong password and unknown email show the same message.
- [ ] Create a project, edit it, reload: it is still there. Open it in another browser after logging in: it resumes.
- [ ] Upload a PDF. In Storage the file sits under `<your-user-id>/<project-id>/`.
- [ ] A second account sees none of the first account's projects.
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
- **Account deletion** is not available in the app. Deleting an auth user needs the service key, so it belongs in a Supabase Edge Function. Deleting a project removes its files and revisions.
- **Drawing analysis** is not connected. Uploaded files are stored privately, but no quantities are extracted until an extraction service is added (see `docs/architecture.md`).
- **Backups.** Use Supabase backups or point-in-time recovery on a paid plan, and remember that database and storage are backed up separately.
- This setup was tested against Postgres with the same migration and against the production build under the real headers. It has not been run against your live Supabase project.
