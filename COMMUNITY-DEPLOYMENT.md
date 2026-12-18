# Community release gate

This branch adds an authenticated text-only Community with existing Firebase Auth, Firestore membership, posts, comments, personal Like toggle, reports and owner moderation. The owner UID reuses the existing server-side administrator rule. Members may join immediately; suspended and removed memberships cannot self-reactivate. No email addresses or private profile records are copied into Community. Display names are self-selected, not verified identities.

## Before merging

1. Confirm the Firebase project is telecomhu-1c41c and sign in with the authorized project administrator. Compare the CURRENT deployed Firestore rules with the repository version. Preserve any live rules not present in GitHub. Do not deploy wholesale if the live rules differ; merge the Community-only additions into the current rules and review them.
2. Use Firebase Rules Playground / Emulator to test: anonymous read denied; signed-in nonmember denied feed; instant join; owner cannot elevate role or restore suspended status; active member create/read permitted, cannot edit moderation fields or another user's membership; removed post and its comments inaccessible to members; admin can suspend/restore, remove/restore, pin, review reports and moderate comments. Check existing Academy, profiles and articles still work.
3. Publish the reviewed rules. For a CLI-authenticated administrator, after checking live rules: `firebase deploy --only firestore:rules --project telecomhu-1c41c`.
4. Create the two composite indexes listed in firestore.indexes.json (collection scope, status ascending + createdAt descending, communityPosts and comments). Add them in the Firebase Console without deleting existing indexes. Wait until both are enabled.
5. Test authenticated Community in a staging environment with a separate ordinary account and the existing administrator. Verify no exposure on logout or suspension. Only then merge this branch and validate GitHub Pages deployment. Until then production navigation stays on the existing demo.
6. Check Firestore usage, billing limits, abuse controls and backups. This MVP does not yet include rate limiting, attachments, public profile verification, aggregate likes, pagination beyond its 50/100-record windows, or a full moderation audit trail. Keep it a limited beta until those controls are reviewed.

No backend rules or indexes have been deployed by committing these files. GitHub Pages alone does not activate Firestore security rules.
