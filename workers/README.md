# Verified certificate email setup (Firebase Spark compatible)

This Worker checks Firestore every 15 minutes for certificates whose status is `verified`. It looks up the learner's **verified Firebase Authentication email** and sends a branded notification via Resend with a link to their private certificate dashboard. It does not attach a PDF: the learner signs in to download/print the certificate, so the email does not expose a private certificate file.

## Accounts and deployment

1. Create a free Cloudflare Workers account at https://dash.cloudflare.com/ and a Resend account at https://resend.com/.
2. In Resend → Domains, verify a sending domain that you control by adding the requested DNS records. Use an address such as `Telecom Digital Hub <certificates@your-verified-domain.example>` for the `RESEND_FROM` secret. Do not use an unverified domain.
3. In Google Cloud Console for Firebase project `telecomhu-1c41c`, create a **dedicated service account** with only the permissions needed for Firestore document reads, creation of `verificationEmails` documents, and Firebase Authentication user lookups. Download its JSON key securely. The exact IAM permissions should be tested before enabling the schedule. Never commit the key to GitHub.
4. Create a Cloudflare Worker using `workers/verified-certificate-email.js` as the Worker script. Configure a cron trigger `*/15 * * * *` (UTC), or deploy from the `workers` directory using the supplied `wrangler.toml` file.
5. Under Cloudflare Worker → Settings → Variables and Secrets, create these **encrypted secrets**:
   - `SERVICE_ACCOUNT_JSON`: the entire service-account JSON file (including private key). Check Cloudflare's current secret size limit; service-account JSON must fit.
   - `RESEND_API_KEY`: the Resend sending API key.
   - `RESEND_FROM`: verified sender, e.g. `Telecom Digital Hub <certificates@yourdomain.com>`.
6. Publish the latest `firestore.rules` to Firebase Console and test an exam pass, certificate saving, admin verification, and Worker execution. Confirm Resend's email logs and the Firestore `verificationEmails` delivery record.

**Security:** The service account is a high-privilege credential. Keep it in Cloudflare encrypted secrets only. Restrict IAM, rotate compromised keys, and never paste keys in chat or commit them. The Worker never trusts browser-supplied email or certificate status; it reads both directly from Firebase. Only verified Firebase Authentication email addresses are eligible.

**Behavior and limitations:** First deployment will email existing verified certificates unless they already have a `verificationEmails` record. Check existing records before enabling the schedule. The scheduled task is not instantaneous (up to ~15 minutes). It sends once per certificate ID/path and does not resend when a certificate is toggled between statuses. Resend idempotency protects against accidental retries. If a delivery attempt fails, the next scheduled check retries. If Firestore logging fails after provider acceptance, the same idempotency key is reused. The log is service-account-managed and does not require changes to client Firestore rules.

**Current certificate caveat:** `academy.html` must correctly save passed exam certificates. Verify that the generated certificate ID matches the Firestore document ID before production rollout. No certificate email is sent for missing records.

**Billing:** Firebase remains on Spark. Cloudflare Workers and Resend have independent free-plan limits, which may change. Review both providers' limits and account settings.

**Testing:** Deploy without a cron trigger first, test against a controlled learner with a verified email and a reviewed certificate, inspect Cloudflare logs and Resend logs, then enable the cron trigger. The Worker endpoint does not send mail on HTTP requests; only scheduled executions send mail.


## Optional: Community post and comment alerts (Spark compatible)

The existing certificate schedule remains unchanged. A second cron at
`2,17,32,47 * * * *` handles Community alerts separately. Deploy this
change only after verifying the existing certificate Worker and its secrets are
configured. Community alerts are **disabled by default**.

### Configure and verify

- In Firestore Indexes → Single field, enable an **ascending collection group**
  index on `comments.createdAt` (the `communityPosts.createdAt` collection
  index is normally automatic). Wait until the index is ready.
- Confirm the existing service account may read Community posts and nested
  comments and may read/write the private `communityEmailCheckpoints` and
  `communityEmailDeliveries` collections. Never weaken browser-facing
  Firestore rules or expose the service account key.
- Set `COMMUNITY_ALERT_TO` as a secret to the owner's approved destination.
- Set `COMMUNITY_ALERT_ADMIN_UID` to the owner's Firebase Auth UID so their
  own posts/comments do not trigger alerts.
- Set `COMMUNITY_ALERT_START_AT` to the ISO-8601 UTC timestamp at which
  notifications should begin. This prevents a historical notification flood.
- Retain the existing encrypted `SERVICE_ACCOUNT_JSON`, `RESEND_API_KEY`,
  and `RESEND_FROM` secrets. Ensure Resend permits sending to the intended
  address and that the sender domain is verified.
- Deploy both modules; enable the separate Community cron; set
  `COMMUNITY_ALERT_ENABLED=true` only after reviewing the configuration.
- Test with authorized non-admin Community activity. Confirm the test email
  arrives, the delivery receipt is written, and a second run does not resend.

The poll may take up to 15 minutes under normal volumes. Each invocation checks
up to four posts and four comments/replies and persists a cursor for backlogs.
It ignores owner-authored or deleted content, checks exact Community paths, and
does not send post bodies, comment bodies, or images. Failed sends retry; an
ambiguous attempt older than 23 hours is flagged for admin review rather than
risking duplicate emails. Resend receipts and checkpoints are private. Tests:
`node --test workers/community-alerts.test.mjs`.

The Worker is not the same as a realtime Firestore creation trigger. Real-time
Cloud Functions deployment requires the Blaze billing plan. Do not upgrade or
deploy production credentials without the owner's authorization.
