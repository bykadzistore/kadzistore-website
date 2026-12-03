KADZI STORE WEBSITE — GUEST BROWSING UPDATE

WHAT CHANGED
- Public visitors can browse the store catalog, product details, marketplace games, listings and listing details.
- Guest access is read-only. Purchases, top-ups, profile, orders, chats, finance and listing creation require sign-in.
- Added a visible website sign-in entry for guests.
- Kept Google OAuth and email/password registration.
- Email registration requires a password of at least 8 characters and a unique KADZI username.
- Google users without a KADZI username are prompted to choose one.
- Username setting still uses the existing kds_auth_set_platform_username RPC; the database function enforces uniqueness and does not replace an already-set username.
- Legal acceptance remains required before authenticated actions.
- Payment routes, wallet rules, Vercel rewrites and Telegram Mini App source are not changed.

FILES
- index.html — current public website with guest browsing.
- web-auth.js — guest/public-read allowlist and login/registration handoff.
- admin.html, admin-app.js, admin-ui.js — preserved admin project files.
- vercel.json, callback.html, auth/callback.html — preserved routing/auth files.
- catalog.html, privacy.html, terms.html, robots.txt, sitemap.xml.
- Existing icons/social image and SQL/source snapshots are included.

GITHUB COMMIT
1. Open the repository bykadzistore/kadzistore-website.
2. Upload the contents of this ZIP into the repository root, preserving the included folders.
3. Replace existing files when GitHub asks; do not delete files outside this ZIP.
4. Commit message: Enable public guest browsing on KADZI STORE website.
5. Vercel should deploy from the existing main branch. Keep the project root directory as ./ and keep kadzistore.com as the primary domain.

IMPORTANT
- Do not run the SQL files in this ZIP as part of this frontend deployment.
- No Supabase Edge Function deployment is needed for this frontend change.
- No Telegram Mini App files need to be committed to the Telegram Mini App repository.

NOTE: add_gram_ton_withdrawal.sql and migrations/*.sql are included as existing project source files only. Do not execute them for this guest-browsing deployment.
