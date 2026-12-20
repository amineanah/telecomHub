# Personalized dashboard
Draft extends profile.html; the existing profile editor and Academy certificates remain below the new overview.

- Users save internal articles from the homepage/Knowledge Hub and published dynamic article detail pages. Off-site links and tool cards are excluded.
- Course panel reads existing opt-in enrollment documents; it does not expose browser-local/unenrolled study progress.
- Recent tools are private and opt-in (default off). Only supported tool IDs and latest open timestamps are written; clearing deletes recorded entries, and pausing stops new writes. No workspace inputs or uploads are collected.
- Active community members see their own non-deleted discussions (up to 100 loaded, sorted by date); comments and reactions remain in the community.
- Recommendations are rule-based using specialization and enrollment/bookmark exclusions, not a paid AI service.

## Release checklist
1. Verify current production rules and compare the exact proposed additions; deploy Firestore rules before the corresponding production frontend. This changes own-enrollment reads and adds narrowly scoped owners-only dashboard collections, without broadening community read access or changing store rules.
2. Test in Firebase emulator/staging, including anonymous/signed-out and two separate users, plus denied cross-account reads/writes and disabled history writes.
3. Verify no enrollment, enrollment with completion, bookmark add/remove, opt-in/pause/clear, actual community membership and signed-out states. Test desktop and phone in a real browser.
4. Review the privacy notice changes; merge and publish only with owner approval.
