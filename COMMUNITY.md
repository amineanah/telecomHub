# TelecomHub Community

The [Community page](https://www.telcomdigitalhub.com/community.html) uses the same Firebase project, Authentication session, and default Firestore database as the main platform. The previous preview address redirects to the current page. No content is seeded.

## Release

GitHub Pages publishes the site. Firestore rules have a separate release in project `telecomhu-1c41c`.

1. Open [Firestore Rules](https://console.firebase.google.com/project/telecomhu-1c41c/firestore/databases/-default-/rules) and compare the current rules with [firestore.rules](firestore.rules). Keep a copy of the active version. Preserve any other rules maintained directly in the console.
2. Merge the section between the two `TelecomHub Community v1` comments inside the existing database documents block. Verify the owner UID matches the administrator used for articles and certificates. Check that no broader rule grants other access to Community paths. Publish the merged rules. If the repository contains the complete reviewed rules, the equivalent CLI command is `firebase deploy --only firestore:rules --project telecomhu-1c41c`.
3. Check that a signed-out visit offers sign-in, that signing in returns to Community and that choosing Join shows the feed. A member must have an active membership to open a discussion. If a membership read fails, the page hides the feed and joining controls. Never enable broad access to resolve a permission error.
4. Sign in as the existing administrator and join. Administration contains Members and Reports. Pin and delete controls appear on discussions. Restore lets a suspended or removed account choose to join again.

## Membership analytics

Sign in as the owner and open [Administration → Members](https://www.telcomdigitalhub.com/community.html#admin). Active members are accounts that currently have Community access, including the owner. The all-time total counts each account that joined once, including former members. Restored users appear under Left until they rejoin.

The chart and joining totals use each account's original join date. The last 7 and 30 calendar days include today in the browser's local time zone. The figures refresh with the existing member list and at local midnight. Status filters apply only to the list. No additional queries, database writes or analytics services are required.

Run `node _tests/community.stats.test.mjs` with Node.js 22.7 or newer to check the totals and date boundaries.

## Data

- `communityMembers/{uid}` stores the chosen display name and membership state. The owner and individual member can read that record. Only the owner can list memberships.
- `communityPosts/{id}` stores the discussion with an optional compressed JPEG. The page re-encodes photos locally and accepts up to 240,000 characters for the encoded image. The public article storage bucket is never used for member photos.
- Likes use one document per account under the post. Comments and one level of replies are stored under that same post. Removing a post clears its content and retains only a timestamp and deletion marker so the former thread cannot be attached to a replacement. Child records can remain in Firestore and require separate cleanup for an erasure request.
- Only the active administrator can read or dismiss reports. Account IDs enforce authorship. A display name is not an identity check.
- The page loads pinned posts and the latest 15 records, then loads more on demand. Topic filters apply to the loaded records. Every visible post has a likes listener. Comments load when expanded.

## Local rules test

From a disposable checkout with a compatible Java runtime, Node.js and the Firebase CLI, run these commands from the repository root. The test only runs against a loopback emulator and clears the isolated test database.

```sh
npm install --no-save firebase@12.4.0 @firebase/rules-unit-testing@5
firebase emulators:exec --project demo-community --only firestore "node _tests/community.rules.test.mjs"
```

The test exercises membership changes, access to posts and replies, author identity, image restrictions, moderation, reports, and access to existing published articles.
