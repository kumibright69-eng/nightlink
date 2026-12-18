# NightLink

NightLink is an adults-only dating site for West African cities. The public flow is email signup, manual Mobile Money activation, profile setup, same-city discovery, and mutual-match messaging. A new account is not a paid membership until an admin confirms the transfer. Existing members imported from the old site are not charged again.

## Development

Use Node 22, install dependencies with `npm ci`, and start Netlify Dev on port 8889. Apply the migrations to the local database using `env -u NETLIFY_DB_URL netlify db migrations apply` while the dev server is up. Identity email delivery and authentication require a deploy connected to the project’s Identity instance; use a Deploy Preview to check those flows. The application uses Netlify Database for member and moderation records and Netlify Blobs for profile photos.

## Payment and administration

The one-time membership fee is GH₵100, sent to the published Mobile Money number. There is no automated collection or settlement check. In `/admin`, compare the submitted reference against the receiving wallet, confirm the amount and status, and only then approve. The review and membership unlock are atomic. A duplicate reference cannot activate another account.

The dashboard is visible only to confirmed Identity users with the server-managed `admin` role. Give the intended administrator an Identity account by invitation or confirmed signup, then assign that role to the account. Never grant the role through a public form or client metadata. During preview review, use test accounts and references only; do not send real transfers.

## Legacy cutover

Keep the old Supabase project available and unchanged until migration and verification are complete. Use the same confirmed email to claim an imported membership in Netlify Identity; old passwords and sessions are not transferred. The import copies account identifiers and matching emails, profiles, likes, matches, messages, blocks, and reports. Legacy photo references point to the original public avatar bucket, which must remain available while those photos are in use. Old billing, verification documents, and subscription events are not copied or modified by the import; audit any outstanding billing separately before launch.

Run `node scripts/import-legacy.mjs --check` with authorized source and destination connections supplied in `LEGACY_DATABASE_URL` and `NETLIFY_DB_URL`. It performs a dry run inside a destination transaction and rolls back. Check it against the destination preview branch first. Schedule a cutover window, prevent new writes on the old app, and run the same command without `--check` after the production migration is applied. The production app keeps membership and payment instructions closed until the import commits successfully. The script leaves source tables unchanged and fails the entire destination transaction on incompatible records rather than silently dropping them. Confirm the administrator is available and review aggregate counts before opening memberships.

## Release checks

Verify on the target deploy: confirmation email and password reset; two accounts in the same city; denied member and admin routes before approval; rejection and approval of separate test references; duplicate reference rejection; mutual match, chat, blocking, and report review; and an imported member skipped past the paywall. Use a separate confirmed account to test administrator denial for ordinary users.
