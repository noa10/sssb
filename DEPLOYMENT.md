# Plesk setup and operation

This is a Node.js 22 application with MariaDB 10.5. It adds a visitor chat and a protected staff dashboard to the existing website. It sends customer password-reset emails when SMTP is configured; quotation and enquiry notifications still rely on visitors choosing to send a message using their own apps. The AI provider is disabled until configured. Never expose API keys or database credentials in files under the public document root.

## Before deploying

- Confirm the database and user are correct and do not overwrite any existing data. The migrations create tables if absent; back up existing data and review the SQL files in `migrations/` before running them.
- Confirm HTTPS for the site. Enter your Plesk database password and AI provider key only in the hosting environment, never in git or browser JavaScript.
- Decide on and publish an appropriate privacy notice, retention period, backup and deletion process, and the staff account identities. Confirm your permissions to use the product documents and that their contents are appropriate for public AI answers.
- Choose an AI provider that permits public customer-facing chat and whose data policies meet your needs. OpenCode Go's suitability for this use remains unconfirmed. This app supports an OpenAI-compatible Chat Completions API through `AI_PROVIDER=openai-compatible`; the actual provider, endpoint, model and credentials must be configured and tested. No provider is enabled by default. Do not set mock mode in production.
- Keep `AI_HOURLY_LIMIT` conservative and set a provider-side budget; these are limits, not a guaranteed spending cap. `WHATSAPP_NUMBER` should only be set once the business number is confirmed.

## File layout

Plesk Application Root is `/test.semenanjungselatan.com`; its Document Root is `/test.semenanjungselatan.com/public`. The Git checkout must be deployed into that application root. Keep Node source, `node_modules`, migration files and uploads **outside** `public`. The parent application folder must not be web-served by another domain. The repository is arranged as follows:

```text
application root/
  app.js
  package.json
  package-lock.json
  server/
  scripts/
  migrations/
  admin/
  uploads/          # private uploads, including products/; or an absolute path outside document root
  public/
    index.html
    ...other website pages...
    assets/
```

The repository already contains the website pages and assets under `public/`, so a Git deployment to the application root does not require manually copying them. Do not put `.git`, `node_modules`, source code, backups, configuration, private uploads or `.env` files into `public/`. Check `public/` has no old private files before going live.

For an existing Plesk Git deployment, verify the repository's deployment path is the **application root**, not `public/`. If Plesk currently deploys the old root-level website into `public/`, change the deployment path before deploying this layout. Check for untracked files in both locations and back them up before removing anything. Keep `uploads/` and hosting configuration outside Git and ensure deployments preserve them. Deploy only the intended branch and commit after they have been pushed.

Plesk Git commonly uses a separate repository and deployment directory; a successful Git pull or deployment only updates files. It does not install npm dependencies, run migrations, create staff accounts or restart the Node app. Those are separate setup steps below.

## Configure in Plesk

1. Select Node.js 22, npm, application root as above, document root `public`, startup file `app.js`, and production mode.
2. Configure environment variables from `.env.example` in Plesk, or keep them in a private `.env` file in the application root. The app loads that file at startup; values already set in the process environment take precedence. Restrict the file to its owner (`chmod 600 .env`), keep it outside the document root, and restart the app after changing it. Set `APP_ORIGIN` to the exact HTTPS origin without a path or trailing slash. Use the Plesk database host, database name, user and password. Set `UPLOAD_DIR` to a writable private absolute path outside every web root. `TRUST_PROXY=1` is appropriate only when direct access to Node is blocked and Plesk is its trusted reverse proxy; verify this with your host.
3. In the Node.js interface, run **NPM Install**. Run `npm run migrate` with the same environment variables. Use a database account permitted to create tables during migration, then restrict runtime privileges where possible. Review any migration error; never delete or reset the existing database as a troubleshooting step.
4. In an interactive server terminal, run `npm run staff` to provision the first staff user. Choose a unique strong password of at least 8 characters; the script prompts without displaying it. If Plesk's command runner is non-interactive, use the host's SSH or terminal feature instead. There are no default staff credentials or public staff sign-ups.
5. Restart the Node app. Visit `/admin` over HTTPS, sign in, add reviewed company/product content and upload approved searchable text PDFs. Items default to draft in the dashboard workflow; publish only content approved for public use. To add the website catalogue, follow the catalogue import and product sync steps below. Test the visitor chat and staff review.
6. Test direct URLs for `.env`, `.git`, server source, migration files and unapproved documents. All must be inaccessible. Test a visitor cannot access another conversation or staff data. Plesk may serve `public/` directly, so protect secrets at the actual document-root boundary, not just through Node routing.

The application requires outbound HTTPS to the chosen AI provider. A database outage stops new requests; provider errors leave the enquiry visible to staff. Password recovery requires outbound SMTP access. The email and WhatsApp links use the visitor's own apps; check the destinations before launch. Avoid testing live AI without considering provider charges.

New conversations begin with a saved welcome message. Standalone greetings and common misspellings are handled locally. When a product search has no matches, it can retry an unambiguous one-character typo in published titles; model numbers remain exact. If no source is found, the configured AI may classify the visitor's message as a greeting, thanks, help request or small talk. Only a fixed conversational reply or a request for clarification is shown in that case; this classification may incur provider charges. If the provider is unavailable, the app falls back to the clarification.

Assistant replies support basic formatting and links. Visitors can drag the top-left handle (or focus it and use the arrow keys) to resize the panel, and expand it to fullscreen from the header. Escape leaves fullscreen first, then closes the panel. External links in an assistant response are clickable only while the exact HTTPS destination appears in published knowledge; same-site links remain available. Product cards are built from the current published rows in `catalogue_products` joined to published knowledge, so products added or edited in the Products dashboard appear without re-importing `products.json`. They link to the public product page and manufacturer, using the stored image or the website asset. If a product is retired, unpublished or its linked knowledge is not published, its card is hidden. Removing the manufacturer source from the published record also removes that link. Staff transcripts retain the original message text.

## Customer accounts and message retention

Visitors must sign in or create a customer account to start or continue a chat. To attach a guest chat created before accounts became required, they must create or sign in to an account with the same email address **in the browser that started the chat**. The browser's guest token proves ownership; knowing the email address alone does not grant access. A visitor can also end the old guest chat before signing in with a different email. Signing out does not end an account's chat. A new chat can be started after the previous chat ends or expires.

Apply `003_customer_accounts.sql` to the intended database before starting this version of the application. `npm run migrate` includes it, or on an existing installation run the migration separately with the application's database environment:

```bash
node scripts/migrate.js 003_customer_accounts.sql
```

Registration collects and saves the customer's name, email, phone number and company. Each new chat uses the account's saved details; customers can update them under **Edit account details**. Existing accounts with missing details must complete their account once before starting a new chat. Consent must be accepted for every new chat.

Apply `004_customer_profiles.sql` as well, using `npm run migrate` or on an existing installation:

```bash
node scripts/migrate.js 004_customer_profiles.sql
```

It adds the profile columns and copies details from the most recent linked conversation into existing accounts that do not have them. Review the migration before running it and back up the database first.

Apply `008_customer_password_resets.sql` to enable password recovery, using `npm run migrate` or on an existing installation:

```bash
node scripts/migrate.js 008_customer_password_resets.sql
```

The table has a unique customer index so a new request replaces the previous reset link. If an earlier draft of this migration was already applied with the non-unique `idx_customer_password_resets_customer` index, replace it with `uq_customer_password_resets_customer` before deploying.

Password recovery sends a single-use link that expires after 30 minutes. Configure either `SMTP_URL` (an `smtp://` or `smtps://` URL), or `SMTP_HOST` with `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER` and `SMTP_PASSWORD`. Set `MAIL_FROM` to a sender address accepted by the mail service and keep `CONTACT_EMAIL` set for replies. Test delivery and spam handling before launch. Without SMTP, development logs the reset link instead of sending it, while production returns the same generic response but does not deliver an email.

Customer email addresses are not verified. Someone could register an address they do not control, so password recovery depends on control of that mailbox. Arrange a suitable verification process before relying on these accounts in production.

A conversation expires 30 days after it was started, regardless of later activity. Both customer and staff views stop showing its messages at the cutoff. The application deletes expired user and assistant message rows on startup and then approximately every 15 minutes while the Node process is running. Conversations and their enquiry contact details remain available to staff. Starting this version will also delete messages in existing conversations that are already 30 days old. This cleanup does not remove information retained in database backups, server logs or by an AI provider; manage those retention periods separately.

For cleanup when the web process is stopped or idle, configure a Plesk scheduled task to run `scripts/purge-expired-messages.js` every 15 minutes using Node.js 22 and the same database environment as the app. The script removes expired chat messages and expired password reset tokens. For example, if the application's private `.env` file contains that environment, the task can run:

```bash
node --env-file=/test.semenanjungselatan.com/.env /test.semenanjungselatan.com/scripts/purge-expired-messages.js
```

Use the Node.js 22 executable path provided by the host if `node` in scheduled tasks resolves to another version. Keep the environment file outside `public/` and do not put credentials in the scheduled command. Check Plesk's task output and alert on failures: neither a stopped process nor a failed scheduled job can delete retained data until it runs successfully. Git deployment does not create scheduled tasks.

## Quotation requests

Apply `006_quotation_requests.sql` to the intended database before deploying the quotation feature. It depends on the earlier conversation and customer-account migrations. Run it with the application's database environment or include it with `npm run migrate`:

```bash
node scripts/migrate.js 006_quotation_requests.sql
```

Signed-in customers can use **Request quotation** during an active chat. The form uses their account contact details, the published product catalogue and relevant manufacturer-specific details. It refreshes the catalogue when opened; if the catalogue cannot load, customers can retry or enter an Other request. A selected catalogue product is checked again when the request is sent, and customers are asked to review the list if it has changed or is no longer published. Existing requests retain their saved product and contact details. The team reviews each structured request in the linked **Enquiries** detail; the existing enquiry status remains the staff workflow. A confirmation is added to the transcript and the enquiry's update time changes. No email or manufacturer notification is sent automatically.

The request stores a snapshot of the account contact details and survives the 30-day chat-message purge. Deleting its enquiry permanently removes the associated requests. If the migration is missing, existing enquiry details continue to load but new quotation requests cannot be submitted. Update the published privacy notice and retention procedures to cover these records.

## Import the website catalogue

Legacy installs may still have Ballenger International (Sports) data (`scripts/migrate-fxc-sports.js` predates the FXC merge). Ballenger Sports, FXC (Sports) and FXC (Military) are now combined under the single `fxc` company (`FXC (Military & Sports)`, page `fxc.html`). Remove any stale static copy of `fxc-sports.html` or `ballenger-international.html` so the app can redirect old links with 301 to `/fxc`, and reconcile `catalogue_products` / `knowledge_catalogue_imports` rows with `company_id = 'fxc-sports'` to `company_id = 'fxc'` before running catalogue import or backfill. Restart the app and verify that `/api/catalogue` lists all 22 FXC products under `fxc`.

The importer converts `public/assets/data/products.json` into individual published product entries and company profiles, with source attribution. It does not import brochure PDFs, prices, stock, or unverified company certifications. Review the catalogue and manufacturer sources before exposing the assistant publicly; specifications may change and the catalogue's verification date applies to the entire catalogue.

The default command is an offline preview; it does not connect to a database:

```bash
npm run catalogue
```

Before importing, point the environment at the intended database and apply `002_catalogue_imports.sql` through `npm run migrate`, or apply just that migration to an existing installation:

```bash
node scripts/migrate.js 002_catalogue_imports.sql
```

With the same environment, inspect the target and existing records without changing them:

```bash
npm run catalogue -- --check
```

If the printed database target is correct and any conflicts are resolved, import the entries:

```bash
npm run catalogue -- --apply
```

When using a local `.env` file, prefix the corresponding Node script with `node --env-file=.env` (for example, `node --env-file=.env scripts/import-catalogue.js --check`). Shell environment values override `.env` values; make sure the local port is the MariaDB port. Plesk needs the same commands run with its own environment after the code has been deployed; Git deployment does not import database records.

Each catalogue record has a permanent key based on its company/product ID. Re-running the importer skips it without changing staff edits, chunks or publication status. Changed source data is reported for staff review rather than automatically replacing an existing entry. If a key disappears or an untracked staff item has the same title, reconcile it before importing. If there are other untracked company or product entries, review them for duplicates; `--acknowledge-unmapped` permits an import only after that review and still refuses exact title conflicts. Do not rename catalogue IDs casually; a missing old key blocks a subsequent import to prevent duplicates. Keep independent staff creation paused during reconciliation.

## Product records and the public product pages

Products are now stored in the database and drive the staff Products dashboard, the public company/category pages, the catalogue counts and the AI knowledge base. `public/assets/data/products.json` remains the seed file and the source of fixed company/category metadata; it is not the live product source.

Apply the product table before starting this version:

```bash
node scripts/migrate.js 005_product_catalogue.sql
```

`npm run migrate` includes it. On an existing installation, run the catalogue importer above first so each product has a knowledge item, then create the product rows that link the website and the assistant. Preview first, then apply:

```bash
npm run catalogue:products -- --check
npm run catalogue:products -- --apply
```

The sync script matches the `products.json` products to their imported knowledge items, inserts published `catalogue_products` rows with the existing image assets, and links the records. It is idempotent: existing rows and staff edits are skipped, and unlinked products are reported instead of guessed. When using a local `.env` file, prefix the command with `node --env-file=.env`, for example `node --env-file=.env scripts/backfill-product-catalogue.js --check`.

> **Warning — category/order sync limits.** Although inserts skip existing rows, `--apply` still overwrites `product_category` and `sort_order` on existing `catalogue_products` rows from `products.json`, including values staff have edited in **Products**. Always preview with `--check` first, and afterwards re-check each affected product's category and display order in **Products**. The sync also does not rebuild linked `knowledge_items` or `knowledge_chunks`, so the assistant keeps the previous category/order wording from the composed facts until the product is saved in **Products** (a save rebuilds its knowledge and chunks in the same transaction). The public pages, which read `catalogue_products`, update immediately while chat answers may lag.

In **Products**, staff can create and edit a product with a company, name, product type, summary, rich-text description, specification rows, specification note, feature rows, manufacturer HTTPS source, image, display order and status. The company and public URL key are fixed after creation so existing anchors and enquiry links do not break. Use **Retired** to hide a product while keeping its record. **Delete product** permanently removes the catalogue row, its linked product knowledge and chunks, and its uploaded image after confirmation; this cannot be undone. Draft and retired products are hidden from the public pages and from AI retrieval; published products are available in both immediately after saving.

Each save runs in one database transaction: it updates the product row, writes the linked `knowledge_items` record with the same publication status and composed plain-text facts, and rebuilds `knowledge_chunks`. Product-linked knowledge is omitted from the Knowledge library; staff edit those records only in Products. Do not add new items with the product kind in Knowledge. The catalogue importer and product sync do not overwrite staff edits.

The description uses Quill in the dashboard. The server sanitizes the HTML again on save and once more when serving the public API; only paragraphs, line breaks, bold, italic, underline, strike, headings, lists, blockquote, links, inline code and preformatted text are retained. Styles, classes, images, scripts and unsafe link schemes are removed. The assistant receives plain text, not HTML.

Product images must be JPG, PNG or WebP, no larger than 5 MB, and are validated by file signature rather than filename. They are stored with random names under `UPLOAD_DIR/products`, outside the public document root, and served at `/media/products/<name>` with immutable caching and `nosniff`. A replaced upload is deleted only after the saved transaction succeeds, and deleting a product removes its uploaded image after the database transaction commits. Existing catalogue images stay under `public/assets/img/products/`; a product without an image uses its company logo.

Public pages fetch `GET /api/catalogue`, which returns only published products whose linked knowledge is also published. `public/assets/js/catalogue.js` then updates company cards and rich product details, the product index, header/menu counts, category counts and homepage statistics. If JavaScript is disabled or the API is unavailable, the existing static HTML remains as the fallback. A successful empty catalogue shows no published products and updates the counts. This is intentional because Plesk may serve the `.html` files directly. Staff changes appear on the next page load; there is no separate publish or cache purge step.

After deployment, check `/api/catalogue` over HTTPS, one company page and the product counts, create and publish a test product in **Products**, confirm its image and rich text, and confirm a chat answer can produce its product card. Also confirm the Knowledge section refuses to edit the linked item, that an uploaded file is stored outside `public/`, and that deleting a test product removes it from the catalogue, AI knowledge and upload directory.

## Add company knowledge

The catalogue importer covers products and manufacturer profiles, not SSSB's own company profile. The approved content from the About, Our Policy and Contact pages can be published as four company entries (profile, quality policy, offices/contact, and leadership/team) with:

```bash
node scripts/seed-company-knowledge.js --apply
```

Without `--apply` the command only previews the entries. It inserts each entry as published and skips any title that already exists, so it does not overwrite staff edits. Review the content and publication status in the dashboard afterwards. The entries deliberately exclude personal mobile numbers and direct staff email addresses; use the general office contact details. Re-running the command only adds missing titles.

### Review existing profiles and TC1150 after the catalogue update

The importer and backfill do not overwrite existing records or refresh their search chunks. For an installation with existing knowledge, staff should complete these steps after deploying the updated files:

1. Before running the import and backfill described above, review any unlinked **JFD TC1150 Transport Chamber** knowledge entry and retain any staff-authored facts that must be carried into the product record. Linking it to a product and later saving that product rebuilds the knowledge from the product fields.
2. Run the catalogue import and product backfill previews and apply commands above, resolving reported conflicts first. In **Knowledge**, review **Semenanjung Selatan (SSSB) company profile** and update its diving category to include JFD, Seacraft and Shark Marine. Review **JFD company profile** and add TC650, TC1000 and TC1150 Transport Chamber to its product list as appropriate. Preserve other staff edits and the intended publication statuses. If either profile is missing, the company seed or catalogue importer respectively can add it.
3. In **Products**, open **TC1150 Transport Chamber** and review its existing fields. Its product type should describe a two-person chamber, and its summary or features should say it accommodates two divers or a patient and a seated attendant. Use `https://www.jfdglobal.com/media/z0fkcjec/tc-mds-751_r1.pdf` as the manufacturer source. Preserve other staff edits, carry forward any relevant facts noted in step 1, and save with the intended publication status. Do this even if backfill just linked the product: it does not rewrite an older linked knowledge entry.
4. Saving each Knowledge profile rebuilds its search chunks; saving the product rebuilds its linked knowledge and chunks in the same transaction. Verify the saved entries, the live product page and a chat enquiry. The import preview may still report a changed source hash after manual edits because it retains the original import provenance; review the saved content rather than treating that report as a failed save.

### Update quotation wording in an existing installation

Existing entries are not updated by the seed. After deploying this version, a staff member should open **Knowledge**, search for **Semenanjung Selatan (SSSB) offices and contact**, and review its current content and publication status. In the **Enquiries** paragraph, incorporate the approved wording below while retaining any other staff edits:

> Product enquiries, procurement requirements and after-sales support can be directed to the head office, the central region branch or the northern branch. To request a quotation, visitors can submit a request through the website chat or contact the SSSB team directly. The team confirms pricing, availability and delivery.

Save the entry with the intended publication status. Saving through the Knowledge editor rebuilds its search chunks in the same transaction, so published content becomes searchable without rerunning the seed. If the title does not exist, use the seed command above instead. Verify the saved wording in the editor and test a quotation enquiry in chat; preserve any deliberate staff changes rather than replacing the whole record.

The Knowledge editor can permanently delete non-product content, including its search chunks and, for a PDF, the stored file. Product-linked knowledge cannot be deleted there; delete the product in **Products** instead. The Enquiries detail panel can permanently delete an enquiry, which removes the conversation, transcript, quotation requests, contact details and the customer's link to it. Both actions ask for confirmation and cannot be undone.

## Local development

Configure the same environment variables for a local disposable MariaDB database; `NODE_ENV=development` and `AI_PROVIDER=mock` avoid a paid AI service. When using an OpenAI-compatible service on the same computer, development mode also permits `AI_BASE_URL` over HTTP for `localhost`, `127.0.0.1` or `[::1]`. Remote AI services and all production connections require HTTPS. The app loads `.env` from the project root on startup. Use `node --env-file=.env` when running the migration or staff scripts, which do not start through the app. Set `APP_ORIGIN` to the exact local URL including `http://` and the listening port. The website pages and assets are served from `public/` in both development and production. Apply `005_product_catalogue.sql` and run `npm run catalogue:products -- --apply` to populate the local product pages, or create products in the dashboard instead.

`npm test` runs local automated checks, including visitor and staff HTTP journeys against a simulated database, product validation and knowledge sync, media serving, and a sample PDF extraction. These checks do not verify MariaDB SQL, HTTPS proxy configuration, a real AI provider or Plesk deployment; those require separate environment-specific checks.

## Search indexing

Set APP_ORIGIN to the public HTTPS origin. Route /, all .html requests, /products/*, /robots.txt and /sitemap.xml through Express. In Plesk, check that static file handling does not serve the original HTML ahead of Node. Keep /assets/ available for static files. Restart Node after template, asset or registry changes to refresh cached HTML. On LiteSpeed-hosted Plesk staging, add these rules to the server-only public/.htaccess after its noindex header. The internal /__ssr/ target hands existing files to Express without changing the browser URL.

```apache
RewriteEngine On
RewriteCond %{THE_REQUEST} \s/+index\.html[?\s] [NC]
RewriteRule ^index\.html$ / [R=301,L]
RewriteRule ^$ /__ssr/index.html [PT,L]
RewriteRule ^[a-z0-9-]+\.html$ /__ssr/$0 [PT,L]
```

Do not add these rules to production until launch is approved. When configuring production, omit staging's X-Robots-Tag header. Express serves the canonical URL, catalogue links and optimized asset URLs from the forwarded request.

Check the page source on a brand page for a canonical URL and published product links. Open one product and verify that its title, specifications and enquiry link appear in the HTML. Check /sitemap.xml for the production hostname before submitting it in Google Search Console. Keep staging behind access controls.

## Optimized assets

Run npm ci and npm run build in the application root before restarting Node. Rebuild after changing public images, styles or scripts. The first build generates responsive AVIF and WebP files using Sharp. Subsequent builds reuse existing image variants. Keep .optimized alongside server, outside the document root. Route all /optimized/ requests (including .js and .css) to Express. Preserve Accept and Accept-Encoding and honor Vary if using a proxy cache.

Without a build the app uses original assets. The build covers static images in public/assets/img of at least 16 KB. Staff uploads are served unchanged. Production caches catalogue reads for five seconds per process. Product changes invalidate the local snapshot immediately. Run npm test after building to include the optimized asset integration test.

## Search and analytics rollout

- Keep APP_ORIGIN=https://test.semenanjungselatan.com on test. Preserve its server-only public/.htaccess containing `Header always set X-Robots-Tag "noindex, nofollow"`. Never copy that file to production. Verify the header on / and /products.html after every deployment. Allow crawling so search engines can see noindex. Express also excludes test responses and returns 404 for the test sitemap.
- Production currently advertises https://www.semenanjungselatan.com as canonical. Set APP_ORIGIN to the final production HTTPS origin, redirect the alternate hostname to it, and verify canonical links and sitemap entries match. After launch submit only that origin's /sitemap.xml in the existing Search Console property. Inspect the test homepage and a category URL for noindex after recrawl. Compare production clicks, impressions, CTR and average position by page and query over consecutive 28-day periods, and review page indexing weekly.
- Leave GA4_MEASUREMENT_ID blank on test. Before enabling production analytics, review privacy disclosures and consent requirements and disable automatic form tracking in the web stream. Set the production G- measurement ID, restart Node and verify page views and generate_lead in GA4 Realtime. Confirm generate_lead remains a key event. The method parameter distinguishes a successful initial chat from a quotation. No message or account fields are passed to the event.

### SSSB Production stream

GA4 property 571779687 uses stream 16637575741 for https://www.semenanjungselatan.com. Set `GA4_MEASUREMENT_ID=G-1W5NEYW45V` in the production environment only. Enhanced measurement is off. The property already counts generate_lead once per event without a default monetary value. Use the event-scoped Enquiry method dimension to distinguish chat and quotation, or filter contact_click by whatsapp, phone and email. A click does not confirm an enquiry. Check view_item on individual product pages by item name, brand and category. Verify the live tag after deployment without sending test customer details.
