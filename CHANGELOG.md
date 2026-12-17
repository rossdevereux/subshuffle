# Changelog

All notable changes to the **SubShuffle** project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- **Training Session Designer & Multi-Match Improvement Trends** ([#53](https://github.com/rossdevereux/subshuffle/issues/53)):
  - Added [`TrainingSession`](packages/shared/src/types.ts), [`TrainingSessionBlock`](client/src/types.ts), and [`TeamImprovementTrends`](server/src/types.ts) models plus offline FA 4-part practice templates and England Football Learning helpers in [`packages/shared/src/trainingResources.ts`](packages/shared/src/trainingResources.ts) and [`client/src/utils/trainingResources.ts`](client/src/utils/trainingResources.ts).
  - Added backend trend aggregation (`computeTeamImprovementTrends`), `https://`-only `resourceUrl` sanitization (`validateSafeResourceUrl`), team-scoped CRUD endpoints (`GET/POST /api/teams/:teamId/training-sessions`, `PUT/DELETE /api/training-sessions/:id`) in [`api.ts`](server/src/routes/api.ts), storage & cascade deletion in [`storage.ts`](server/src/db/storage.ts), and Firestore rules in [`firestore.rules`](firestore.rules).
  - Added the `/training` **Training** workspace (`TrainingSessionPlanner.tsx` & `TrainingPage.tsx`), multi-match lookback trend cards (`Last Match`, `Last 3`, `Last 5`, `Full Season`), collapsible private coach reflections, England Football Learning Library integration (`https://learn.englandfootball.com/sessions`), editable FA 4-part session blocks, coach sheet copy/print, and saved-session controls (`MatchdayContext.tsx`, `Navbar.tsx`, `FixtureManager.tsx`, and `locales/*.ts`).
  - Added mobile pitchside **Training Plan** checklist modal (`mobile/app/training.tsx`, `MobileMatchdayContext.tsx`, `mobile/app/_layout.tsx`, and `mobile/app/(tabs)/index.tsx`) plus unit/IDOR tests in [`trainingSessions.test.ts`](server/src/tests/trainingSessions.test.ts) and Playwright E2E coverage in [`training-session-planner.spec.ts`](e2e/training-session-planner.spec.ts).

## [1.14.0] - 2026-12-17

### Added
- **Live Match Buzzer Restart & Inline Sub Schedule Reconfiguration** ([#50](https://github.com/rossdevereux/subshuffle/issues/50)):
  - Added `buzzerAnchorSeconds` on `LiveMatchPeriodTimer` and `subIntervalMinutes` persistence on `LiveMatchState` across [`packages/shared/src/types.ts`](packages/shared/src/types.ts), [`client/src/types.ts`](client/src/types.ts), [`server/src/types.ts`](server/src/types.ts), and [`clampLiveMatchStateTimers`](server/src/services/rotationService.ts) so coaches can restart the **Next Rotation Buzzer** from the current match clock without pausing or resetting the main Match Stopwatch.
  - Added `fromPeriod` and `fromMinute` mid-game support to [`generateSuggestedSubstitutions`](server/src/services/rotationService.ts) and `GET /api/fixtures/:id/suggested-subs` in [`api.ts`](server/src/routes/api.ts) to regenerate remaining substitution windows from the live on-pitch/bench lineup.
  - Added **Restart Buzzer** and an inline **Configure Schedule** panel directly inside [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) (supporting interval presets, subs-per-window, `Ensure everyone is a sub at least once`, interval-only mode, clearing future scheduled subs, and `Escape` scoping) while preserving `subIntervalMinutes` across live actions in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx).
  - Added mobile parity in [`live-match.tsx`](mobile/app/live-match.tsx), [`MobileMatchdayContext.tsx`](mobile/src/context/MobileMatchdayContext.tsx), and [`matchNotificationService.ts`](mobile/src/services/matchNotificationService.ts) with automatic OS background alarm rescheduling, plus unit and Playwright E2E coverage in [`liveMatchState.test.ts`](server/src/tests/liveMatchState.test.ts) and [`live-match-persistence.spec.ts`](e2e/live-match-persistence.spec.ts).
- **Post-Match Areas of Improvement & Coach Reflection** ([#51](https://github.com/rossdevereux/subshuffle/issues/51)):
  - Added categorized grassroots focus area catalog (`MATCH_FOCUS_AREAS`) and extended `PostMatchRecording` with `improvementFocusAreas` and `customFocusAreas` across [`packages/shared/src/matchFocusAreas.ts`](packages/shared/src/matchFocusAreas.ts), [`client/src/utils/matchFocusAreas.ts`](client/src/utils/matchFocusAreas.ts), [`server/src/utils/matchFocusAreas.ts`](server/src/utils/matchFocusAreas.ts), and `types.ts`.
  - Added validation and sanitization (`sanitizePostMatchRecording`) in `PUT /api/fixtures/:id/post-match` ([`api.ts`](server/src/routes/api.ts)), multi-select **Areas of Improvement** chips, custom focus tags, and coach-private **Coach Match Thoughts & Training Notes** in [`PostMatchModal.tsx`](client/src/components/PostMatchModal.tsx), training-focus summary badges in [`FixtureManager.tsx`](client/src/components/FixtureManager.tsx) and [`AllFixturesTable.tsx`](client/src/components/AllFixturesTable.tsx), mobile parity in [`live-match.tsx`](mobile/app/live-match.tsx) and [`mobileDataNormalizer.ts`](mobile/src/services/mobileDataNormalizer.ts), plus automated tests in [`postMatchReflection.test.ts`](server/src/tests/postMatchReflection.test.ts) and [`fair-play-minutes.spec.ts`](e2e/fair-play-minutes.spec.ts).

### Fixed
- **Live Match Scheduled Substitution Player Name Truncation on Mobile** ([#52](https://github.com/rossdevereux/subshuffle/issues/52)):
  - Removed single-line `truncate` on **Scheduled Mid-Game Rolling Substitutions** cards in [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) and stacked `OFF:` and `ON:` player names onto separate `break-words` lines across scheduled substitutions, **Upcoming Scheduled Rotation**, and **Upcoming Suggested Rotation** so both player names remain completely readable on narrow mobile screens.
  - Added flex wrapping safeguards (`flex: 1`) on `subInfo` rows in [`live-match.tsx`](mobile/app/live-match.tsx) and mobile Playwright E2E regression coverage in [`live-match-persistence.spec.ts`](e2e/live-match-persistence.spec.ts).

## [1.13.4] - 2026-11-29

### Security
- **Medium, Low & Dependency Supply-Chain Security Hardening** ([#49](https://github.com/rossdevereux/subshuffle/issues/49)):
  - Added [`securityHeaders.ts`](server/src/middleware/securityHeaders.ts) (`isAllowedCorsOrigin`, `securityHeadersMiddleware`, `stripProdErrorDetailsMiddleware`) and updated [`server/src/index.ts`](server/src/index.ts) + [`firebase.json`](firebase.json) to enforce origin-allowlisted CORS, `1mb` JSON limits, disabled `X-Powered-By`, HSTS, `Permissions-Policy`, `Content-Security-Policy` headers across all hosting targets, and stripped `details` from 4xx/5xx error payloads in production.
  - Hardened [`support.ts`](server/src/routes/support.ts) with `MAX_SUMMARY_LENGTH` (`200`), `MAX_DESCRIPTION_LENGTH` (`5000`), control-character sanitization (`stripControlChars`), bounded diagnostic telemetry fields, per-UID/IP sliding-window rate limiting (`429`), and production upstream error masking.
  - Completed GDPR erasure in [`StorageManager.deleteUserAccount`](server/src/db/storage.ts) to delete Firestore `users/{uid}/payments/*` subcollections, added Stripe subscription cancellation on `DELETE /api/account/me` in [`api.ts`](server/src/routes/api.ts), added `maskEmailForLog` in [`billing.ts`](server/src/routes/billing.ts), gated Stripe customer email lookup on verified emails (`emailVerified`), and switched entity ID generation across [`api.ts`](server/src/routes/api.ts) and [`admin.ts`](server/src/routes/admin.ts) to `crypto.randomUUID()`.
  - Gated client/admin dev mock tokens and role overrides behind `import.meta.env.DEV` across [`firebase.ts`](client/src/firebase.ts), [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx), [`PaywallModal.tsx`](client/src/components/PaywallModal.tsx), [`OnboardingContext.tsx`](client/src/components/onboarding/OnboardingContext.tsx), [`SupportTicketModal.tsx`](client/src/components/support/SupportTicketModal.tsx), [`adminApi.ts`](client/src/utils/adminApi.ts), [`dashboardApi.ts`](client/src/utils/dashboardApi.ts), [`admin/src/adminApi.ts`](admin/src/adminApi.ts), and [`admin/src/App.tsx`](admin/src/App.tsx), plus `__DEV__`-gated mobile Firebase key fallback in [`mobileAuthService.ts`](mobile/src/services/mobileAuthService.ts).
  - Untracked runtime [`store.json`](server/data/store.json) from Git via `.gitignore` and [`server/.dockerignore`](server/.dockerignore), applied non-breaking `npm audit fix` updates (resolving `body-parser`, `fast-xml-parser`, `qs`, `seroval`, and `vite` advisories), and expanded [`securityHardening.test.ts`](server/src/tests/securityHardening.test.ts).

## [1.13.3] - 2026-11-29

### Security
- **Critical & High Authentication, Tenant Isolation, Firestore Rules, Webhook & OAuth Hardening** ([#48](https://github.com/rossdevereux/subshuffle/issues/48)):
  - Hardened [`optionalAuth`](server/src/middleware/auth.ts), `requireAuth`, and [`requireActiveSubscription`](server/src/middleware/requireActiveSubscription.ts) so spoofing headers (`x-user-*`, `x-subscription-*`, `x-bypass-subscription`), mock tokens, and unverified base64 JWTs are strictly rejected in production.
  - Closed unauthenticated and cross-tenant IDOR gaps in [`StorageManager`](server/src/db/storage.ts) (`hasTeamAccess`, `filterTeamsForUser`, `getTeams`) and [`api.ts`](server/src/routes/api.ts) (`authorizeTeamAccess`, `requireAuthInProduction`), adding ownership validation across all fixture/team sub-routes, blocking mismatched `teamId` bulk imports and `dev-user-123` delete exemptions, removing `...req.body` mass assignment, enforcing `https://` validation on `mapsUrl`, and using private `Cache-Control` headers for live status in production.
  - Locked down [`firestore.rules`](firestore.rules) (`adminUsers`, `settings`, `users/{uid}`, and `stripe_events` denied to client SDKs, `email_verified == true` enforced for email-based team matching, and `ownerId`/`ownerEmail` protected from non-owner updates).
  - Enforced mandatory `stripe-signature` verification (`POST /api/billing/webhook`), allowlisted checkout/portal redirect URLs (`validateSafeRedirectUrl` in [`billing.ts`](server/src/routes/billing.ts) & [`PaywallModal.tsx`](client/src/components/PaywallModal.tsx)), added authenticated headers on [`WhatsAppExportModal.tsx`](client/src/components/WhatsAppExportModal.tsx) and `https://` guard on [`FixtureManager.tsx`](client/src/components/FixtureManager.tsx), and hardened mobile browser OAuth deep-link handoff with a single-use `state` nonce without `refreshToken` URL leakage ([`RootLayout.tsx`](client/src/RootLayout.tsx), [`mobileAuthService.ts`](mobile/src/services/mobileAuthService.ts), [`auth.tsx`](mobile/app/auth.tsx)).
  - Added defensive authorization and hardening tests in [`securityHardening.test.ts`](server/src/tests/securityHardening.test.ts).

### Added
- **Security Audit & Defensive Penetration Testing Subagent**:
  - Added [`security-pentest-specialist.md`](.agents/agents/security-pentest-specialist.md) and registered it in [`AGENTS.md`](AGENTS.md) to conduct authorized workspace security reviews, RBAC/IDOR authorization checks, Firestore rules audits, webhook integrity reviews, dependency/secret scanning, and local mock-harness security regression tests.

## [1.13.2] - 2026-11-29

### Fixed
- **Reliable Stripe Payment Persistence, Webhook User Resolution & Invoice History Backfill** ([#47](https://github.com/rossdevereux/subshuffle/issues/47)):
  - Added `subscription_data.metadata` (`uid`, `plan`) in `POST /api/billing/create-checkout-session` and extracted `extractInvoiceMetadata`, `extractInvoiceSubscriptionId`, and `persistStripeInvoicePayment` helpers in [`billing.ts`](server/src/routes/billing.ts) so Stripe invoice webhooks resolve both legacy (`invoice.subscription`) and nested (`invoice.parent.subscription_details.metadata.uid`) payloads.
  - Enhanced `resolveUserForWebhook` in [`billing.ts`](server/src/routes/billing.ts) with Stripe Subscription/Customer API enrichment and Firebase Auth email fallback (`lookupAuthUserByEmail` in [`claims.ts`](server/src/auth/claims.ts)), prevented unresolved `invoice.payment_succeeded` / `invoice.payment_failed` events from being marked completed in `stripe_events` (returning HTTP `500` so Stripe retries cleanly), backfilled `checkout.session.completed` invoices, and expanded card brand/last4 metadata when missing.
  - Updated [`StorageManager.getUserSubscription`](server/src/db/storage.ts), `saveUserSubscription`, `upsertAdminUser`, and [`requireActiveSubscription.ts`](server/src/middleware/requireActiveSubscription.ts) to preserve and backfill real user emails instead of retaining the `'user@therovers.local'` placeholder.
  - Added [`syncBillingHistoryFromStripe`](server/src/routes/billing.ts) to automatically backfill historical Stripe invoices when `GET /api/billing/history` finds an empty local ledger or `?sync=true` is requested, and updated [`adminApi.ts`](client/src/utils/adminApi.ts) and [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx) with a **Sync Invoices** control, error retry handling, and distinct active-subscriber empty state.
  - Added automated unit and HTTP integration tests in [`billing.test.ts`](server/src/tests/billing.test.ts) and [`stripeBilling.test.ts`](server/src/tests/stripeBilling.test.ts).

## [1.13.1] - 2026-11-29

### Fixed
- **Automatic Past-Day Fixture Completion & Nearest Upcoming Active Fixture Selection** ([#46](https://github.com/rossdevereux/subshuffle/issues/46)):
  - Added [`autoCompletePastFixture`](server/src/services/rotationService.ts) and [`StorageManager.autoCompletePastFixtures`](server/src/db/storage.ts) (wired into `GET /api/fixtures` and `GET /api/fixtures/:id` in [`api.ts`](server/src/routes/api.ts)) to automatically mark past-day fixtures (`date < today`) left as `Upcoming`, `In Progress`, or `isLive: true` as `Completed`, stop running `liveMatchState` period timers, and idempotently credit minutes without double-counting while leaving same-day fixtures active.
  - Added deterministic [`selectNearestActiveFixture`](packages/shared/src/fixtureSelection.ts) and `autoCompletePastFixturesList` helpers across [`@subshuffle/shared`](packages/shared/src/index.ts), [`fixtureUtils.ts`](client/src/utils/fixtureUtils.ts), [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx), and [`MobileMatchdayContext.tsx`](mobile/src/context/MobileMatchdayContext.tsx) so Web and Mobile always default to today's live match or the chronologically nearest upcoming fixture (earliest `date` and `kickOffTime`) instead of sticking on past games or picking the furthest future fixture.
  - Added automated unit and API integration tests in [`fixtureLifecycle.test.ts`](server/src/tests/fixtureLifecycle.test.ts).

## [1.13.0] - 2026-11-29

### Added
- **Positional Priority Percentages (`80% / 20%` Time Splits)** ([#45](https://github.com/rossdevereux/subshuffle/issues/45)):
  - Extended `Player` with `positionPercentages?: Partial<Record<BroadPosition, number>>` in [`packages/shared/src/types.ts`](packages/shared/src/types.ts), [`server/src/types.ts`](server/src/types.ts), and [`client/src/types.ts`](client/src/types.ts).
  - Added interactive positional percentage sliders, `-5%`/`+5%` steppers, stacked split bar, and quick-preset selectors (`80/20`, `70/30`, `60/40`, `50/50`) with automatic `100%` balancing in [`PlayerFormModal.tsx`](client/src/components/squad/PlayerFormModal.tsx) and helper utilities in [`playerUtils.ts`](client/src/utils/playerUtils.ts).
  - Updated [`SquadManager.tsx`](client/src/components/SquadManager.tsx) and [`CSVImportModal.tsx`](client/src/components/squad/CSVImportModal.tsx) to display positional percentage badges on player cards and preserve `PositionPercentages` in CSV export/import, with normalization in [`api.ts`](server/src/routes/api.ts).
  - Enhanced [`rotationService.ts`](server/src/services/rotationService.ts) (`normalizePositionPercentages`, `getPositionPreferenceScore`, `generateFairRotation`, `buildPlannedInGameSubs`, `findBestOutgoingPitchPlayer`, `generateSuggestedSubstitutions`, `rebalanceRemainingPeriods`) to track in-match positional minutes and dynamically balance stints toward each player's target split while preserving Fair Play equal playing time, backed by new tests in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts).
- **Whole-Game Continuous Substitution Plan (`1 Period — Whole Match`)**:
  - Added `1 Period (Whole Match — Continuous Sub Plan)` option in [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx) and [`EditFixtureModal.tsx`](client/src/components/EditFixtureModal.tsx) (supporting match durations up to 120 minutes), along with a 1-click **`⚡ Whole Match Plan`** toggle in [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) and the mobile Touchline Console ([`mobile/app/(tabs)/index.tsx`](mobile/app/(tabs)/index.tsx), [`mobile/app/live-match.tsx`](mobile/app/live-match.tsx), `setWholeMatchMode` in [`MobileMatchdayContext.tsx`](mobile/src/context/MobileMatchdayContext.tsx)).
  - Enhanced [`rotationService.ts`](server/src/services/rotationService.ts) (`generateFairRotation`, `buildPlannedInGameSubs`, `reconcileMatchSquadPlannedSubs`, `generateWhatsAppAnnouncement`) to generate multi-window rolling substitutions across a single continuous whole-match period with full fair-play minute tracking and unit test coverage in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts).
- **Project Subagent Configuration (`.agents/agents/`)**:
  - Configured five specialized subagent definitions in `.agents/agents/` to support parallel and domain-isolated engineering workflows across the monorepo:
    - [`fullstack-specialist.md`](.agents/agents/fullstack-specialist.md): Web client (`client/`, `admin/`), Express/Firestore backend (`server/`), and shared algorithms (`packages/shared/`).
    - [`mobile-specialist.md`](.agents/agents/mobile-specialist.md): Expo SDK 52 / React Native mobile app (`mobile/`), native Google Sign-In, and touchline Live Match console.
    - [`qa-test-specialist.md`](.agents/agents/qa-test-specialist.md): Backend unit/integration test suites (`server/src/tests/`) and Playwright E2E testing across desktop, mobile, and tablet viewports (`e2e/`).
    - [`release-docs-compliance-specialist.md`](.agents/agents/release-docs-compliance-specialist.md): Synchronous dual-changelog maintenance (`CHANGELOG.md`, `CHANGELOG.user.md`), `docs/USER_GUIDE.md` validation (`npm run lint:docs`), GDPR/COPPA compliance, and `beta`-to-`main` release gatekeeping.
    - [`devops-integrations-specialist.md`](.agents/agents/devops-integrations-specialist.md): Google Cloud Run zero-idle-cost deployment, multi-site Firebase Hosting (`live` & `beta`), Firestore rules/TTL, Stripe Billing webhooks, and Jira Service Management integration.

### Changed
- **Focused Mobile Touchline Live Match Companion with Web Planner Handoff (`mobile/`)**:
  - Unified the Pocket-Safe Period Clock, OS background substitution alarms, live scoreboard with goal scorer attribution, 1-tap scheduled and custom in-game substitutions, injury/call-off rebalancing, and read-only starting pitch/bench preview directly onto the main `Live Match` tab ([`mobile/app/(tabs)/index.tsx`](mobile/app/(tabs)/index.tsx)).
  - Streamlined the bottom tab navigation ([`mobile/app/(tabs)/_layout.tsx`](mobile/app/(tabs)/_layout.tsx)) to two focused touchline tabs (`⏱️ Live Match` and `🌐 Web & Account`), hiding heavy pre-match planning routes (`matrix`, `squad`, `fixtures`, `dashboard`) behind [`WebPlannerHandoffScreen.tsx`](mobile/src/components/WebPlannerHandoffScreen.tsx).
  - Added `openWebPlanner` in [`MobileMatchdayContext.tsx`](mobile/src/context/MobileMatchdayContext.tsx) and redesigned [`mobile/app/(tabs)/teams.tsx`](mobile/app/(tabs)/teams.tsx) to hand off complex squad, fixture, holiday, formation, and season matrix management to the full SubShuffle Web Planner while retaining active team switching, support tickets, and Google Play compliant account deletion.

### Fixed
- **Second-Half / Cross-Period Lineup Continuity After Live Substitutions**:
  - Fixed [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) (`executeLiveSubstitution`), [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) (`handleSelectPeriod`), and [`MobileMatchdayContext.tsx`](mobile/src/context/MobileMatchdayContext.tsx) (`executePlannedSub`, `executeImmediateCustomSub`, `applySuggestedPlansToSchedule`) so live and scheduled substitutions executed in Period 1 automatically carry forward to unstarted subsequent periods (`Period 2+`), preventing the team from reverting or transitioning to a different set of players at half-time.

## [1.12.5] - 2026-11-10

### Added
- **Self-Service Account & Data Erasure Page (`/delete-account`)**:
  - Implemented public and in-app self-service account deletion page [`DeleteAccountPage.tsx`](client/src/pages/DeleteAccountPage.tsx) compliant with GDPR Right to Erasure and Google Play Account Deletion Policy.
  - Requires explicit acknowledgement and double-confirmation ("DELETE" input entry) before triggering erasure to protect against accidental loss.
  - Added public route `/delete-account` in [`router.tsx`](client/src/router.tsx) and linked in [`RootLayout.tsx`](client/src/RootLayout.tsx) footer and [`PrivacyPolicyPage.tsx`](client/src/pages/PrivacyPolicyPage.tsx) Section 5.
  - Added Danger Zone in [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx) under Billing & Plan tab directing coaches to account deletion.
- **Backend Cascade Account Deletion API (`DELETE /api/account/me`)**:
  - Created authenticated endpoint in [`routes/api.ts`](server/src/routes/api.ts) (with alias `DELETE /api/users/me`) executing complete cascade data purge:
    - Identifies all teams owned by the requesting coach and purges them.
    - Cascades erasure across all players, squad profiles, positions, and attendance records.
    - Cascades erasure across all match fixtures, period lineups, rolling sub plans, scores, and post-match records.
    - Removes user from `sharedWith`, `sharedMembers`, and `pendingInvites` across other teams.
    - Purges user administration and onboarding records from database.
    - Permanently deletes the user identity from Firebase Authentication via `getAuth().deleteUser(uid)`.
  - Added comprehensive test suite [`accountDeletion.test.ts`](server/src/tests/accountDeletion.test.ts) covering cascade deletion, data isolation, and unauthorized access rejections.
- **Mobile In-App Account Deletion Workflow**:
  - Added `deleteAccount()` method to [`MobileMatchdayContext.tsx`](mobile/src/context/MobileMatchdayContext.tsx) calling backend deletion endpoint and wiping local memory and persistent storage.
  - Added **🗑️ Permanently Delete Account & All Data** destructive action in [`teams.tsx`](mobile/app/(tabs)/teams.tsx) with native double-confirmation alert dialog.

## [1.12.4] - 2026-11-10

### Added
- **Dedicated Public Terms & Conditions Page (`/terms`)**:
  - Added standalone [`TermsPage.tsx`](client/src/pages/TermsPage.tsx) accessible at `https://subshuffle.com/terms` (and `https://subshuffle-beta.web.app/terms`).
  - Outlines coach responsibility and physical safety disclaimers, account and club sharing rules, subscription billing and VAT receipts, intellectual property, and English law jurisdiction.
  - Linked directly in [`RootLayout.tsx`](client/src/RootLayout.tsx) footer alongside Privacy Policy and registered `/terms` route in [`router.tsx`](client/src/router.tsx).
- **Google Play Store App Bundle (`.aab`) & Automated Release Artifacts**:
  - Updated [`.github/workflows/mobile-eas.yml`](.github/workflows/mobile-eas.yml) to compile signed Android App Bundles (`subshuffle-v<version>.aab`) alongside release `.apk` binaries and attach both to GitHub Releases.
  - Added auto-incrementing `versionCode` for Android builds in CI based on build run sequence.
- **Dedicated Public Privacy Policy Page (`/privacy`)**:
  - Added standalone [`PrivacyPolicyPage.tsx`](client/src/pages/PrivacyPolicyPage.tsx) compliant with Google Play Families & Child Safety Policies and UK GDPR.
  - Linked directly in [`RootLayout.tsx`](client/src/RootLayout.tsx) footer and registered public route `/privacy` in [`router.tsx`](client/src/router.tsx).

## [1.12.3] - 2026-11-10

### Added
- **Mobile Custom Substitution Builder & Pitch View Stability** ([#41](https://github.com/rossdevereux/subshuffle/issues/41)):
  - Added dedicated **➕ Custom Sub** action button and builder dialog on the Pitch tab, allowing coaches to configure and schedule exact custom substitutions for any minute without relying solely on auto-generated intervals.
  - Added real-time **⚡ Sub Now (Custom)** dialog directly inside the Live Match touchline console to perform immediate live in-game tactical substitutions between pitch and bench players.
  - Converted the player selection bar on the tactical pitch into a floating non-layout-shifting overlay (`floatingSelectedToolbar`), eliminating screen jumps and visual movement when selecting a player node.
- **Android Native Google Account Sign-In (Credential Manager)** ([#41](https://github.com/rossdevereux/subshuffle/issues/41)):
  - Added native Google Sign-In via [`@react-native-google-signin/google-signin`](mobile/src/services/nativeGoogleSignIn.ts) using Android Credential Manager so coaches can sign in with one tap directly from their device's Google account picker without leaving the app or opening a browser.
  - Implemented `mobileSignInWithGoogleIdToken` in [`mobileAuthService.ts`](mobile/src/services/mobileAuthService.ts) for secure token exchange with Firebase Identity Toolkit (`accounts:signInWithIdp`), preserving seamless sync with existing web accounts, teams, and fixtures.
  - Kept the browser OAuth handoff button as an immediate touchline fallback if Google Play Services is unavailable on the device.
- **Production Android Release Keystore & CI Signing Pipeline**:
  - Generated dedicated 4096-bit RSA release signing keystore with SHA-1 / SHA-256 fingerprints registered on Firebase Android app `com.subshuffle.app` (`942396117037`).
  - Added Expo config plugin [`withReleaseSigning.js`](mobile/plugins/withReleaseSigning.js) and configured GitHub Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) in [`.github/workflows/mobile-eas.yml`](.github/workflows/mobile-eas.yml) to sign APK release artifacts securely.

## [1.12.2] - 2026-11-08

### Fixed
- **Android: "Unmatched Route (`subshuffle:///auth`)" after Google sign-in** — added `mobile/app/auth.tsx` (consumes the OAuth handoff tokens via `completeDeepLinkSignIn` and redirects to the Pitch tab) and a `mobile/app/+not-found.tsx` catch-all redirect, both registered in `mobile/app/_layout.tsx`.
- **Android: Sub Scheduler crashed into Recovery Mode (`Cannot read property 'length' of undefined`)** — `MobileMatchdayContext.tsx` now passes the server's multi-strategy `/suggested-subs` response (`windows[].subChanges[]`) through `normalizeSuggestedSubPlans`, and the scheduler modal in `mobile/app/(tabs)/index.tsx` guards against missing `swaps`.
- **Android: Pitch showed "Empty" for all outfield players and an empty bench on real fixtures** — `@subshuffle/shared` `BUILT_IN_FORMATIONS` now mirrors all 12 server formations and slot codes (`DEF_L`, `MID_C`, `ATT`, …); `normalizeMatchSquad` maps server `PeriodLineup.subs` ↔ `bench` and `playerOutId`/`playerInId` ↔ `offPlayerId`/`onPlayerId`; the pitch view falls back to index matching so no on-pitch player is ever hidden.
- Mobile fixture/squad/post-match saves and server responses are now normalized both ways (including `/stats` via `normalizeMatchPlayerStats` and post-match `custom_minutes` → `exact`), so edits made on the phone stay compatible with the web app.

## [1.12.1] - 2026-11-08

### Added
- **Full Native Mobile App Feature Parity with Web (`mobile/`)** ([#41](https://github.com/rossdevereux/subshuffle/issues/41)):
  - Added [`mobileAuthService.ts`](mobile/src/services/mobileAuthService.ts) and [`MobileAuthScreen.tsx`](mobile/src/components/MobileAuthScreen.tsx) supporting Firebase Email/Password Sign-In, Account Registration, Password Reset, and 1-Tap Google/Browser OAuth Handoff (`subshuffle://auth` deep-link via [`RootLayout.tsx`](client/src/RootLayout.tsx)), with persistent on-device session storage and automatic JWT ID token refresh.
  - Added [`MobileHeaderBar.tsx`](mobile/src/components/MobileHeaderBar.tsx) across all tabs for switching active teams and fixtures, syncing live Cloud Run data, and toggling High-Contrast Sunlight Mode.
  - Upgraded [`PitchAndBenchScreen`](mobile/app/(tabs)/index.tsx) and [`RotationMatrixScreen`](mobile/app/(tabs)/matrix.tsx) with formation switching, goalkeeper/position locking (`PUT /api/fixtures/:id/fixed-positions`), match captain assignment (`PUT /api/fixtures/:id/captain`), Matchday Squad selection, Server Fair Rotation Engine (`POST /api/fixtures/:id/auto-rotate`), Rolling Substitution Scheduler (`GET /api/fixtures/:id/suggested-subs`), and Early Departure / Call-Off rebalancing (`POST /api/fixtures/:id/early-departure`).
  - Upgraded [`SquadScreen`](mobile/app/(tabs)/squad.tsx) with full player CRUD (`POST/PUT/DELETE /api/players`), holiday/unavailable dates calendar management, and CSV bulk squad import (`POST /api/players/bulk`).
  - Upgraded [`FixturesScreen`](mobile/app/(tabs)/fixtures.tsx) and [`LiveMatchScreen`](mobile/app/live-match.tsx) with full fixture CRUD (`POST/PUT/DELETE /api/fixtures`), live scoreboard + goal scorer attribution (`PUT /api/fixtures/:id/score`), multi-player **Joint Players of the Match** awards (`PUT /api/fixtures/:id/player-of-the-match`), and post-match minutes verification (`PUT /api/fixtures/:id/post-match`).
  - Upgraded [`DashboardScreen`](mobile/app/(tabs)/dashboard.tsx) with Team Dashboard leaderboards (`GET /api/teams/:id/dashboard-summary`), Matchday Fair Play (`GET /api/fixtures/:id/stats`), and Season Fair Play charts, and added [`TeamsAndSettingsScreen`](mobile/app/(tabs)/teams.tsx) for multi-team management, assistant coach sharing (`POST /api/teams/:id/share`), team rules/seasons configuration, and in-app support tickets (`POST /api/support/tickets`).
- **Automated Android APK Build & GitHub Release Artifact Attachment** ([#41](https://github.com/rossdevereux/subshuffle/issues/41)):
  - Enhanced [`.github/workflows/mobile-eas.yml`](.github/workflows/mobile-eas.yml) to automatically prebuild (`npx expo prebuild --platform android --no-install`) and compile a standalone `arm64-v8a` Android `.apk` (`./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --build-cache`) on `ubuntu-latest`, uploading `subshuffle-v<version>.apk` (or `subshuffle-v<version>-beta.apk` on `beta`) both as a GitHub Actions run artifact and directly onto GitHub Releases (`gh release upload` / `gh release create`).
  - Linked [`mobile/app.json`](mobile/app.json) (`projectId: "eafdca34-5782-4c42-aa95-2c87f5768e21"`, `owner: "rossdevereuxs-team"`, `runtimeVersion`, `updates.url`, `icon`, `splash.image`, and `android.adaptiveIcon.foregroundImage`) with official SubShuffle icon/splash assets (`mobile/assets/`) and added `expo-updates` (`~0.27.4`) to [`mobile/package.json`](mobile/package.json).

### Fixed
- **Android Native Startup & Post-Login Crash Prevention (`mobile/`)** ([#41](https://github.com/rossdevereux/subshuffle/issues/41)):
  - Updated [`mobile/app/_layout.tsx`](mobile/app/_layout.tsx) so `<Stack>` remains permanently mounted across all auth states (rendering [`MobileAuthScreen`](mobile/src/components/MobileAuthScreen.tsx) as a full-screen overlay instead of unmounting/remounting `RNSScreenStack`), and added a root [`MobileErrorBoundary`](mobile/app/_layout.tsx) recovery card so unexpected render errors never force-close the Android app.
  - Updated [`mobile/app.json`](mobile/app.json) to disable `newArchEnabled` (`false`) and set `updates.checkAutomatically: "NEVER"` so background `expo-updates` reloads do not interrupt or kill the Android activity seconds after launch.
  - Removed Android `Notifications.setNotificationCategoryAsync` JWT storage and Hermes-unsafe `new URLSearchParams` calls from [`mobileAuthService.ts`](mobile/src/services/mobileAuthService.ts) and [`MobileMatchdayContext.tsx`](mobile/src/context/MobileMatchdayContext.tsx), and made `Notifications.setNotificationHandler` initialize lazily inside [`matchNotificationService.ts`](mobile/src/services/matchNotificationService.ts).
  - Added [`mobileDataNormalizer.ts`](mobile/src/services/mobileDataNormalizer.ts) and automated regression tests in [`mobileApp.test.ts`](server/src/tests/mobileApp.test.ts) (wired into [`.github/workflows/mobile-eas.yml`](.github/workflows/mobile-eas.yml)) to sanitize real Firestore team, player, fixture, and `TeamDashboardSummary` payloads when signing in.
- **Mobile & Server CI Build Pipeline Alignment** ([#41](https://github.com/rossdevereux/subshuffle/issues/41)):
  - Aligned [`mobile/package.json`](mobile/package.json) `react` (`18.3.1`), `@types/react` (`~18.3.12`), and Expo Metro bundler dependencies (`expo-asset`, `expo-constants`, `expo-font`, `expo-splash-screen`, `expo-system-ui`, `query-string`) with `react-native@0.76.9` (Expo SDK 52) and added [`mobile/metro.config.js`](mobile/metro.config.js) so `:app:createBundleReleaseJsAndAssets` compiles the Hermes release bundle cleanly in [`.github/workflows/mobile-eas.yml`](.github/workflows/mobile-eas.yml).
  - Updated [`server/tsconfig.json`](server/tsconfig.json) to exclude `src/tests/**/*` from the production `dist/` Docker compilation step so `docker build ./server` succeeds cleanly in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

## [1.12.0] - 2026-11-08

### Added
- **React Native (Expo) Mobile App (`mobile/`) & Shared Domain Package (`packages/shared`)** ([#41](https://github.com/rossdevereux/subshuffle/issues/41)):
  - Created [`packages/shared`](packages/shared/src/index.ts) (`@subshuffle/shared`) containing cross-platform TypeScript domain models (`types.ts`), built-in 5v5/7v7/9v9/11v11 tactical formation coordinates (`formations.ts`), `getFixturePotmIds`, and `formatWhatsAppMatchSummary`.
  - Introduced the React Native (Expo Router) mobile application in [`mobile/`](mobile/app/_layout.tsx) with native bottom tabs (`Pitch & Bench`, `Matrix`, `Squad`, `Fixtures`, `Stats`), an interactive 2D SVG pitch (`react-native-svg`) with haptic tap-to-swap player rotations (`expo-haptics`), WhatsApp sharing (`expo-linking`), PDF match sheet export (`expo-print`), High-Contrast Sunlight Mode, and pocket-safe background substitution & period-end local notifications (`expo-notifications`) in [`matchNotificationService.ts`](mobile/src/services/matchNotificationService.ts).
  - Configured [`mobile/app.json`](mobile/app.json) (`com.subshuffle.app`), [`mobile/eas.json`](mobile/eas.json) (`development`, `beta` APK, and `production` App Bundle / IPA profiles), and the automated GitHub Actions pipeline [`.github/workflows/mobile-eas.yml`](.github/workflows/mobile-eas.yml) (`eas update`, `eas build`, and `--auto-submit`), along with unit tests in [`sharedPackage.test.ts`](server/src/tests/sharedPackage.test.ts).

## [1.11.0] - 2026-11-08

### Added
- **Multiple Players of the Match (Joint POTM Awards) per Fixture** ([#44](https://github.com/rossdevereux/subshuffle/issues/44)):
  - Added `playerOfTheMatchIds?: string[]` to [`Fixture`](server/src/types.ts) (while preserving `playerOfTheMatchId` for backward compatibility) and updated `PUT /api/fixtures/:id/player-of-the-match` and `POST /api/fixtures` in [`server/src/routes/api.ts`](server/src/routes/api.ts).
  - Replaced the single-player dropdown in [`PostMatchModal.tsx`](client/src/components/PostMatchModal.tsx) with an interactive multi-select pill grid and added a matching multi-select **Player(s) of the Match** selector in [`ScoreScorersModal.tsx`](client/src/components/ScoreScorersModal.tsx) so coaches can select two or more joint winners in a single match.
  - Updated [`dashboardService.ts`](server/src/services/dashboardService.ts), [`FairPlayStats.tsx`](client/src/components/FairPlayStats.tsx), [`FixtureManager.tsx`](client/src/components/FixtureManager.tsx), and [`PrintMatchSheet.tsx`](client/src/components/PrintMatchSheet.tsx) to credit and display all joint POTM recipients across season leaderboards, fixture cards, and printed match sheets.

## [1.10.0] - 2026-11-08

### Added
- **Standalone Single-Owner Firewalled Platform Admin Application (`admin/`)** ([#42](https://github.com/rossdevereux/subshuffle/issues/42)):
  - Created an isolated Vite + React + TypeScript Platform Admin Console in [`admin/`](admin/src/App.tsx) (`npm run dev:admin`, `npm run build:admin`) for site-wide user management, **Free for Life (`lifetime`)** subscription grants, team ownership inspection, and full JSON database backup/restore.
  - Added [`requireSuperAdmin`](server/src/middleware/auth.ts) middleware and `GET /api/admin/me` in [`server/src/routes/admin.ts`](server/src/routes/admin.ts) to firewall all `/api/admin/*` endpoints strictly to the configured platform owner (`SUPER_ADMIN_UID` / `SUPER_ADMIN_EMAIL`), returning `403 Forbidden` to regular team owners and coaches.
  - Provisioned dedicated Firebase Hosting multi-sites (`subshuffle-admin` and `subshuffle-admin-beta`) in [`.firebaserc`](.firebaserc), [`firebase.json`](firebase.json), and [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

### Changed
- **Standardize GitHub, Monorepo Package, and Firebase/Cloud Run Naming to `subshuffle`** ([#43](https://github.com/rossdevereux/subshuffle/issues/43)):
  - Renamed the GitHub repository to [`rossdevereux/subshuffle`](https://github.com/rossdevereux/subshuffle) and updated all repository URLs across [`LICENSE`](LICENSE), [`README.md`](README.md), [`CHANGELOG.md`](CHANGELOG.md), [`CHANGELOG.user.md`](CHANGELOG.user.md), [`ReleaseNotesModal.tsx`](client/src/components/ReleaseNotesModal.tsx), and [`changelogService.ts`](client/src/services/changelogService.ts).
  - Updated monorepo package names in [`package.json`](package.json) (`subshuffle`), [`client/package.json`](client/package.json) (`subshuffle-client`), [`server/package.json`](server/package.json) (`subshuffle-server`), and [`admin/package.json`](admin/package.json) (`subshuffle-admin`), as well as the API health check identifier (`subshuffle-api`) in [`server/src/index.ts`](server/src/index.ts).
  - Provisioned the `subshuffle-live` Firebase Hosting site (`https://subshuffle-live.web.app`) and updated [`.firebaserc`](.firebaserc), [`firebase.json`](firebase.json), [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), and [`stagingPipeline.test.ts`](server/src/tests/stagingPipeline.test.ts) to target the `subshuffle` Artifact Registry repository and `subshuffle-api` Cloud Run production service.

### Removed
- **In-App Club Admin Menu & Route (`/admin`) from Coach Web Client** ([#42](https://github.com/rossdevereux/subshuffle/issues/42)):
  - Removed the legacy in-app **Admin** navigation link and `/admin` route from [`Navbar.tsx`](client/src/components/Navbar.tsx), [`router.tsx`](client/src/router.tsx), [`RootLayout.tsx`](client/src/RootLayout.tsx), and [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx), and deleted `AdminPage.tsx`, `AdminPortal.tsx`, `AdminRoute.tsx`, and `client/src/components/admin/*`.

## [1.9.0] - 2026-11-08

### Changed
- **Web Interface Guidelines UI & Accessibility Polish**:
  - Added native dark-mode `color-scheme: dark` and touch ergonomics (`touch-action: manipulation`, `-webkit-tap-highlight-color: transparent`) in [`index.html`](client/index.html) and [`index.css`](client/src/index.css).
  - Added a skip-to-content link (`#main-content`), `prefers-reduced-motion` (`motion-reduce:animate-none`) guards on spinners and pulsing indicators, and explicit `aria-label` attributes on icon-only controls across [`RootLayout.tsx`](client/src/RootLayout.tsx), [`router.tsx`](client/src/router.tsx), [`PitchView.tsx`](client/src/components/PitchView.tsx), [`BenchView.tsx`](client/src/components/BenchView.tsx), [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx), [`SquadManager.tsx`](client/src/components/SquadManager.tsx), [`FixtureManager.tsx`](client/src/components/FixtureManager.tsx), and [`TeamDashboardView.tsx`](client/src/components/TeamDashboardView.tsx).
  - Added keyboard accessibility (`role="button"`, `tabIndex={0}`, `onKeyDown` for Enter/Space, and `focus-visible:ring-*`) on interactive pitch player nodes and bench/rested player cards, `role="dialog"` + `overscroll-contain` on modals, `tabular-nums` on live timers/scoreboards/stats counters, and explicit `htmlFor`/`id` label associations on substitution scheduling forms.

## [1.8.1] - 2026-10-31

### Fixed
- **Unify Live Match Substitution Schedule Data Source & Preserve Multi-Window Plans on Apply**:
  - Fixed `updateMatchSquad` in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) to chronologically simulate multi-window substitutions per period (`simPitch` and `simBench`) rather than checking against the static minute-`0'` lineup, preventing Window 2+ substitutions (where a starter subbed off in Window 1 rotates back onto the pitch in Window 2) from being stripped when applying a plan from [`SuggestedSubsModal.tsx`](client/src/components/SuggestedSubsModal.tsx).
  - Unified the **Next Rotation Buzzer** card and the **Scheduled Mid-Game Rolling Substitutions** panel in [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) to read from the same primary data source (`activeFixture.matchSquad.plannedInGameSubs` via `unexecutedPlannedSubs`), so the buzzer countdown and upcoming rotation preview match the applied schedule instead of querying default 10-minute suggested subs independently.
  - Updated `handleApplyPlanToSchedule`, `handleAddCustomScheduledSub`, and `handleRemoveScheduledSub` in [`SuggestedSubsModal.tsx`](client/src/components/SuggestedSubsModal.tsx) and `handleAddLiveScheduledSub` / `handleRemoveLiveScheduledSub` in [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) to persist immediately (`updateMatchSquad(..., true)`), and added a live sync indicator badge plus an **Apply & Close** action in `SuggestedSubsModal.tsx`.

## [1.8.0] - 2026-10-31

### Added
- **Interactive Match Sub Scheduler, Multi-Player Swaps & "Everyone Rests Once" Rule** ([#39](https://github.com/rossdevereux/subshuffle/issues/39)):
  - Added `SubsPerWindowOption` (`'auto' | 'all_bench' | number`) and `SuggestedSubsOptions` (`subsPerWindow`, `ensureEveryoneSubbedOnce`) to [`server/src/types.ts`](server/src/types.ts) and [`client/src/types.ts`](client/src/types.ts).
  - Enhanced `InMatchTracker`, `findBestOutgoingPitchPlayer`, and `generateSuggestedSubstitutions` in [`rotationService.ts`](server/src/services/rotationService.ts) to support configurable swap counts per window (`Auto`, `1`, `2`, `3`, `All Bench`) and the **Ensure everyone is a sub at least once** (`ensureEveryoneSubbedOnce`) invariant that rotates all non-fixed outfield starters onto the bench before any player is subbed off twice.
  - Updated `filterActivePlannedInGameSubs` and `calculateMatchStats` in [`rotationService.ts`](server/src/services/rotationService.ts) and the `stats` `useMemo` in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) to chronologically simulate multi-window `plannedInGameSubs` within the same period and compute exact player stints.
  - Upgraded [`SuggestedSubsModal.tsx`](client/src/components/SuggestedSubsModal.tsx) with **Subs / Window** pills, the **Ensure everyone is a sub at least once** toggle, an **Apply Plan to Match Schedule** button (which saves multi-window plans to `plannedInGameSubs` and carries end-of-period lineups forward across breaks), and an interactive custom sub scheduler.
  - Upgraded [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) so coaches can view multi-window scheduled substitutions, add new scheduled substitutions mid-match via **+ Schedule Sub**, or remove individual scheduled subs directly on the touchline.
  - Added unit tests in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts) verifying `subsPerWindow`, `ensureEveryoneSubbedOnce`, and multi-window `calculateMatchStats` calculation.
- **Auto-Stop Match Period Timer at Period Duration & Stoppage Time Controls** ([#40](https://github.com/rossdevereux/subshuffle/issues/40)):
  - Added `stoppageSeconds` to [`LiveMatchPeriodTimer`](server/src/types.ts) and implemented [`clampLiveMatchStateTimers`](server/src/services/rotationService.ts) in `rotationService.ts` and [`api.ts`](server/src/routes/api.ts) (`PUT /api/fixtures/:id/live-state` and `GET /api/fixtures/:id/live-status`) to automatically stop running timers at `periodDurationMinutes` (plus optional stoppage time) and prevent runaway clocks when a match tab is closed.
  - Updated [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) to clamp `elapsedSeconds` at `periodDurationSeconds`, sound the referee whistle and persist `isRunning: false` when a period completes, and display a **Period Complete** banner with 1-tap **Go to Period {N+1}** / **Complete Match** actions alongside **+1m Stoppage** and **+3m Stoppage** extensions.
  - Added unit tests in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts) verifying runaway clock clamping and stoppage time extensions.

### Changed
- **Repository Licensing (`PolyForm-Noncommercial-1.0.0` + Commercial Dual-License)**:
  - Updated [`LICENSE`](LICENSE), [`README.md`](README.md), [`package.json`](package.json), [`client/package.json`](client/package.json), and [`server/package.json`](server/package.json) to dual-license SubShuffle under the **PolyForm Noncommercial License 1.0.0** for personal/non-commercial use while requiring a separate commercial agreement for any paid hosting, resale, or commercial monetization.

## [1.7.3] - 2026-10-31

### Fixed
- **Exclude Rested Players & Reconcile Scheduled Mid-Game Rolling Substitutions on Squad Updates** ([#38](https://github.com/rossdevereux/subshuffle/issues/38)):
  - Added `filterActivePlannedInGameSubs`, `buildPlannedInGameSubs`, and `reconcileMatchSquadPlannedSubs` in [`rotationService.ts`](server/src/services/rotationService.ts) and wired server-side reconciliation into `PUT /api/fixtures/:id/squad` ([`api.ts`](server/src/routes/api.ts)), `rebalanceRemainingPeriods`, `calculateMatchStats`, `generateSuggestedSubstitutions`, and `generateWhatsAppAnnouncement`.
  - Updated `updateMatchSquad`, `commitSquadUpdate`, `replaceSquadPlayer`, and `resetMatchSheet` in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) to immediately sanitize and reconcile `plannedInGameSubs` when players are moved to Rested, replaced, or promoted from the bench onto the pitch.
  - Updated [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) (`periodPlannedSubs`, `validSuggestedChanges`, and the automatic whistle alert `useEffect`) to strictly filter out any rested or deselected players and verify that `playerOutId` is currently on the pitch and `playerInId` is currently on the bench.
  - Added regression test suite in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts) covering resting bench players and resting starting players (promoting a bench substitute).

## [1.7.2] - 2026-10-31

### Added
- **Cloud Run & Firebase Functions Best Practices Skill (`cloud-run-functions-best-practices`)**:
  - Created [`.agents/skills/cloud-run-functions-best-practices/SKILL.md`](.agents/skills/cloud-run-functions-best-practices/SKILL.md) and [`references/cloud-run-and-firebase-tips.md`](.agents/skills/cloud-run-functions-best-practices/references/cloud-run-and-firebase-tips.md) encoding official Google Cloud Run and Firebase Functions guidelines on cold-start mitigation, global/lazy SDK initialization, HTTP keep-alive connection reuse, Promise lifecycle & CPU throttling guards, idempotency & out-of-order event reconciliation, `/tmp` (`tmpfs`) memory cleanup, and Secret Manager deployment hygiene.

### Changed
- **Backend Cloud Run & Functions Best-Practices Audit & Hardening**:
  - **Outbound Timeout Guard ([`support.ts`](server/src/routes/support.ts)):** Added `AbortSignal.timeout(10_000)` to Jira Service Management REST API `fetch` calls to prevent hung upstream sockets from stalling Cloud Run request concurrency slots.
  - **Lazy Singleton Stripe Client ([`billing.ts`](server/src/routes/billing.ts)):** Replaced eager module-load Stripe SDK instantiation with `getStripeClient()` lazy initialization configured with `timeout: 10_000` and `maxNetworkRetries: 2`, avoiding cold-start penalties on non-billing routes and ensuring env vars are read after `dotenv` initialization.
  - **Stateless Cloud Run Disk Guard ([`storage.ts`](server/src/db/storage.ts)):** Guarded `saveToFile()` so synchronous `fs.writeFileSync(STORE_FILE)` is skipped when Cloud Firestore is active (`isFirestoreAvailable`) or when running inside Cloud Run (`K_SERVICE`), eliminating event-loop blocking, `EACCES` permission errors, and container `tmpfs` RAM growth on warm instances.
  - **Production Module-Scope Caching ([`changelogService.ts`](server/src/services/changelogService.ts)):** Cached parsed `CHANGELOG.md` AST and package version in memory when `NODE_ENV === 'production'` instead of running synchronous `readFileSync` on every request.
  - **Warm-Instance Auth & Claims Optimization ([`auth.ts`](server/src/middleware/auth.ts), [`claims.ts`](server/src/auth/claims.ts), [`api.ts`](server/src/routes/api.ts), [`index.ts`](server/src/index.ts)):** Added `bootstrappedOwnerUids` warm-instance cache to prevent redundant `setCustomUserClaims` network calls, parallelized user subscription enrichment via `Promise.all` in `listAllUsersWithClaims()`, moved `getAuth` to top-level static import in `api.ts`, and moved `import 'dotenv/config'` to the top of `index.ts` with an `.unref()`ed shutdown timer.

### Fixed
- **Forward-Looking Pitch & Bench State Continuity in Suggested Substitutions** ([#37](https://github.com/rossdevereux/subshuffle/issues/37)):
  - Fixed a bug in `generateSuggestedSubstitutions` ([`rotationService.ts`](server/src/services/rotationService.ts)) where crossing into Period 2+ reset `isOnPitch` and `currentPosition` from the static period baseline lineup, causing players subbed ON in Period 1 (e.g. at Minute `20'`) to be suggested to come ON again in Period 2 (e.g. at Minute `35'`) while already on the pitch, or players subbed OFF in Period 1 to be suggested to come OFF again while already on the bench.
  - Seeded `initSquadTracker()` once from Period 1's kick-off lineup (`squad.lineupsByPeriod[0]`) and maintained continuous forward-looking pitch/bench state, `minutesThisMatch`, and `stintMinutes` across all periods and all three strategies (*Equal Game Time & Unused Subs*, *Positional Match*, and *Rolling Single Sub*).
  - Added state-continuity regression test in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts) verifying that no player is ever suggested to come ON while already on the pitch or come OFF while already on the bench across any substitution window.

## [1.7.1] - 2026-10-31

### Changed
- **GitHub Issue Lifecycle Skill (`github-issue-lifecycle`)**:
  - Updated [`.agents/skills/github-issue-lifecycle/SKILL.md`](.agents/skills/github-issue-lifecycle/SKILL.md) to support creating structured GitHub issues directly from chat conversations (`Workflow 1`), enforcing `beta`-first staging branches (`Workflow 2` & `Workflow 3`), cutting monorepo semantic versions on `beta` (`Workflow 4`), and promoting `beta` into `main` with automated GitHub Release creation (`Workflow 5`).

## [1.7.0] - 2026-10-31

### Added
- **In-App Support Modal with Automated Diagnostic Telemetry & Jira Service Management (JSM) Integration** ([#36](https://github.com/rossdevereux/subshuffle/issues/36)):
  - Built [`server/src/routes/support.ts`](server/src/routes/support.ts) exposing `POST /api/support/ticket` (secured with `requireAuth`) to dispatch categorized coach feedback and bug reports to Jira Cloud REST API v3 (`https://subshuffle.atlassian.net/rest/api/3/issue`) in the `OPS` service project.
  - Mapped client categories directly to `OPS` Issue Type IDs (`bug` -> `10002` [Problem], `feature` -> `10003` [Suggestion], `question` -> `10001` [Question]) and formatted descriptions using Atlassian Document Format (ADF) combining coach narrative paragraphs with a `Diagnostic Telemetry` JSON `codeBlock`.
  - Created [`SupportTicketModal.tsx`](client/src/components/support/SupportTicketModal.tsx) with responsive bottom-sheet/dialog layout (`max-h-[92dvh] flex flex-col`, sticky header and footer), category selector cards, validation alerts, silent background telemetry collection (`SupportTelemetry`), and confirmation view displaying the created `OPS-XX` ticket reference.
  - Added [`AppErrorBoundary.tsx`](client/src/components/support/AppErrorBoundary.tsx) and wired 3 global navigation entry points: User Profile Dropdown ([`UserMenu.tsx`](client/src/components/UserMenu.tsx)), Application Footer next to the version badge ([`RootLayout.tsx`](client/src/RootLayout.tsx)), and unexpected error boundary/banner recovery screens.
  - Added [`server/.env.example`](server/.env.example), [`scripts/setup-jira-secrets.ps1`](scripts/setup-jira-secrets.ps1), and Cloud Run Secret Manager bindings in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) for `JIRA_HOST`, `JIRA_USER_EMAIL`, and `JIRA_API_TOKEN`.
  - Added unit test suite in [`support.test.ts`](server/src/tests/support.test.ts) validating category-to-IssueType mapping, ADF document structure, Basic Auth headers, simulated mode fallback, and 429/502 error handling.
- **Staging Environment (`beta.subshuffle.com`), Multi-Site Firebase Hosting & Dual-Branch CI/CD Pipeline** ([#33](https://github.com/rossdevereux/subshuffle/issues/33)):
  - Configured multi-site Firebase Hosting targets (`live` -> `team-organiser-prod` and `beta` -> `subshuffle-beta`) in [`.firebaserc`](.firebaserc) and [`firebase.json`](firebase.json), routing `/api/**` rewrites to `subshuffle-api` (production) and `backend-api-beta` (staging) in `europe-west1`.
  - Provisioned the `backend-api-beta` Cloud Run service in `europe-west1` (zero-idle scaling from 0 to 2 instances) and whitelisted `beta.subshuffle.com`, `subshuffle-beta.web.app`, and `subshuffle-beta.firebaseapp.com` in Firebase Authentication Authorized Domains.
  - Refactored [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) into a dual-branch CI/CD pipeline (`main` and `beta`) with a `set-env` resolution job that automatically targets `backend-api-beta` + `subshuffle-beta` on `beta` pushes and `subshuffle-api` + `live` on `main` pushes.
  - Added a visual **Beta Test** environment badge in [`Navbar.tsx`](client/src/components/Navbar.tsx) when running on the `beta` or `localhost` origin.
  - Added automated pipeline configuration test suite in [`stagingPipeline.test.ts`](server/src/tests/stagingPipeline.test.ts).
- **Resilient Stripe Webhook Processing, Out-of-Order Reconciliation, User Payment History & 24-Month Firestore TTL** ([#35](https://github.com/rossdevereux/subshuffle/issues/35)):
  - Implemented idempotent Stripe webhook ingestion using a `stripe_events/{eventId}` collection with a 30-day Firestore `Timestamp` TTL (`hasProcessedStripeEvent` and `recordProcessedStripeEvent` in [`storage.ts`](server/src/db/storage.ts)).
  - Added timestamp-based webhook ordering guard (`lastWebhookCreated`) in [`billing.ts`](server/src/routes/billing.ts) to detect out-of-order/stale webhook deliveries (`event.created < lastWebhookCreated`) and reconcile authoritative status via `stripe.subscriptions.retrieve()`.
  - Built per-user payment ledger (`users/{uid}/payments/{invoiceId}`) recording `invoice.payment_succeeded` and `invoice.payment_failed` events with card brand/last4 metadata, invoice PDF/hosted links, and a 24-month native Firestore `Timestamp` TTL (`expireAt`).
  - Added `GET /api/billing/history` endpoint and `fetchBillingHistory()` client helper in [`adminApi.ts`](client/src/utils/adminApi.ts).
  - Added **Payment History & Receipts** panel in [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx) under the **Billing & Plan** tab, featuring a responsive desktop table (`sm:table`), mobile stacked cards, status pills (`Paid`, `Failed`, `Refunded`), direct PDF receipt links (`📄 Receipt ↗`), and a free-trial empty state.
  - Added unit test suite in [`billing.test.ts`](server/src/tests/billing.test.ts) covering 24-month `expireAt` Firestore `Timestamp` generation, duplicate event idempotency, out-of-order reconciliation via `stripe.subscriptions.retrieve()`, and descending payment history ordering.

### Changed
- **Persist Cloud Run Stripe Secrets Across Deployments**:
  - Added [`scripts/setup-stripe-secrets.ps1`](scripts/setup-stripe-secrets.ps1) to provision `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Google Cloud Secret Manager (without trailing CRLF newlines), grant Secret Manager IAM access to the Cloud Run runtime service account, and mount the secrets onto `subshuffle-api`.
  - Updated [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) and [`README.md`](README.md) to use `--update-env-vars NODE_ENV=production` and `--update-secrets` instead of `--set-env-vars`, preventing deployments from wiping existing Cloud Run environment variables.

## [1.6.1] - 2026-10-25

### Fixed
- **Preserve User Subscriptions & Entitlements on Admin User Profile Updates**:
  - Resolved an issue in [`storage.ts`](server/src/db/storage.ts) where saving onboarding state or updating user profiles stripped existing `subscription` details from `AdminUser` documents.
  - Enhanced `upsertAdminUser` to actively query and merge with existing stored profiles (`getAdminUserByUid`), preserving subscription status, tiers, onboarding progress, and custom claims across both memory and Firestore.
  - Added `{ merge: true }` to Firestore `adminUsers` document updates to prevent unmentioned profile and entitlement fields from being overwritten.
  - Updated [`OnboardingContext.tsx`](client/src/components/onboarding/OnboardingContext.tsx) to attach active user authentication headers during onboarding synchronization.

## [1.6.0] - 2026-10-25

### Added
- **Interactive New Coach Setup Wizard & Guided Spotlight Tour** ([#28](https://github.com/rossdevereux/subshuffle/issues/28)):
  - Built an interactive 3-step setup modal wizard ([`OnboardingWizardModal.tsx`](client/src/components/onboarding/OnboardingWizardModal.tsx)) guiding newly registered coaches through club format configuration, squad roster setup, and their first weekend fixture.
  - Implemented 1-tap FA youth format presets (5v5, 7v7 [default], 9v9) embedding FA rules, default period counts, period durations, and 50%+ equal game time compliance thresholds.
  - Provided 3 squad kick-start pathways: 1-click "Try with Demo Players" (instant 10-player FA-balanced squad), manual quick-add form (name, number, broad position), and CSV file import drop.
  - Built a guided spotlight tour ([`SpotlightTour.tsx`](client/src/components/onboarding/SpotlightTour.tsx)) leading directly to the "Magic Moment", highlighting substitute bench availability (`[data-tour-target="bench"]`), 1-tap Auto-Balance (`[data-tour-target="auto-balance"]`), tactical pitch and period tabs (`[data-tour-target="pitch"]`), and the 50%+ equal game time tracker (`[data-tour-target="fair-play"]`).
  - Added a Matchday Celebration screen highlighting WhatsApp squad announcements and pitchside Live Match stopwatch controls with a "Let's Play! 🚀" launch action.
  - Added replay triggers: "🔄 Replay Setup Wizard" in the Coach User Menu ([`UserMenu.tsx`](client/src/components/UserMenu.tsx)) and Coach User Guide header ([`GuidePage.tsx`](client/src/pages/GuidePage.tsx)).
  - Implemented backend persistence and REST API endpoints (`GET /api/user/onboarding` and `POST /api/user/onboarding`) in [`server/src/routes/api.ts`](server/src/routes/api.ts) and [`server/src/db/storage.ts`](server/src/db/storage.ts), supporting both authenticated users and unauthenticated demo sandbox mode.
  - Added automated unit test suite ([`server/src/tests/onboarding.test.ts`](server/src/tests/onboarding.test.ts)) and Playwright E2E suite ([`e2e/onboarding-wizard.spec.ts`](e2e/onboarding-wizard.spec.ts)) covering multi-step completion, spotlight tour progression, replay shortcuts, and mobile viewports ($390\text{px}$).

### Fixed
- **Desktop Header Breadcrumb Overlap, Tab Label Concatenation & Sub-1440px Layout Congestion** ([#32](https://github.com/rossdevereux/subshuffle/issues/32)):
  - Fixed tab label concatenation bug where period count prefix merged into tab title (e.g. `2-HalfRotation Matrix`), standardizing the secondary navigation tab label to clean, uniform **Rotation Matrix** across all match formats and localized languages.
  - Resolved breadcrumb overlap and layout collisions on intermediate laptop displays ($1024\text{px}$, $1280\text{px}$, $1366\text{px}$) by collapsing secondary action button text (`Live Match` and `Share / Export` labels) into touch-friendly icon buttons on viewports $< 1536\text{px}$ (`< 2xl`), while expanding full text on widescreen monitors.
  - Hidden redundant touchline context switcher (`ContextSwitcher`) on intermediate viewports ($< 1536\text{px}$), freeing over $120\text{px}$ in the header.
  - Refactored [`TrialBadge.tsx`](client/src/components/TrialBadge.tsx) to render compact badges (e.g. `Pro` or `30d`) on intermediate displays, expanding full upgrade reminders only on widescreen displays ($\ge 1536\text{px}$).
  - Hardened breadcrumb pill layout in [`Navbar.tsx`](client/src/components/Navbar.tsx) with explicit `shrink-0` segment wrappers, responsive width bounds (`max-w-[160px] xs:max-w-[200px] sm:max-w-[260px] md:max-w-[340px] lg:max-w-[400px] xl:max-w-[480px] 2xl:max-w-[560px]`), and text truncation constraints, mathematically eliminating internal token overlap between team and fixture selectors.
  - Expanded top navbar container max-width on widescreen monitors (`2xl:max-w-[1700px]`), providing comfortable spacing ($> 400\text{px}$) between the breadcrumb and action group on $1920\text{px}$ HD displays.
  - Added dedicated Playwright E2E test suite in [`desktop-header-navigation.spec.ts`](e2e/desktop-header-navigation.spec.ts) validating tab label uniformity, zero breadcrumb-to-action collisions across laptop and desktop viewports ($1024\times 768$, $1280\times 800$, $1366\times 768$, $1920\times 1080$), graceful text truncation on long club names, and smooth secondary tab bar scrolling.
- **Universal Mobile Layout Hardening, Modal Scroll Containment & Touchline Ergonomics** ([#31](https://github.com/rossdevereux/subshuffle/issues/31)):
  - Resolved nested scrollbars, timeline minute circle gutter clipping, strategy tabs truncation, header title collisions, and sticky footer occlusion in [`SuggestedSubsModal.tsx`](client/src/components/SuggestedSubsModal.tsx), giving the scroll container dedicated clearance (`pb-32 sm:pb-8`) and single scroll containment (`overscroll-contain`).
  - Standardized native bottom-sheet modal ergonomics (`items-end sm:items-center p-0 sm:p-4`, `rounded-t-3xl sm:rounded-3xl max-h-[92dvh] sm:max-h-[92vh]`, `pb-28 sm:pb-6`) and touchline accessibility touch targets ($\ge 44\text{px}$) across [`Modal.tsx`](client/src/design-system/components/Modal.tsx), [`ScoreScorersModal.tsx`](client/src/components/ScoreScorersModal.tsx), [`MatchdaySelectorModal.tsx`](client/src/components/MatchdaySelectorModal.tsx), [`PlayerFormModal.tsx`](client/src/components/squad/PlayerFormModal.tsx), [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx), and [`AuthModal.tsx`](client/src/components/auth/AuthModal.tsx).
  - Hardened the tactical 2D pitch canvas in [`PitchView.tsx`](client/src/components/PitchView.tsx) with a minimum height (`min-h-[380px]`) and responsive token card constraints (`min-w-[76px] sm:min-w-[92px] max-w-[88px] sm:max-w-[108px]`) with safe player name truncation, eliminating node overlaps on $360\text{px}$ to $375\text{px}$ mobile viewports.
  - Enhanced the Rotation Matrix in [`RotationMatrix.tsx`](client/src/components/RotationMatrix.tsx) by pinning the player name column (`sticky left-0 bg-slate-900/95 z-10 shadow-[2px_0_8px_rgba(0,0,0,0.6)]`) for horizontal table swiping, and introduced a mobile-optimized **Period Cards** view toggle on small viewports ($< 640\text{px}$) for stacked card inspection.
  - Eliminated mobile header horizontal overflow in [`LandingHero.tsx`](client/src/components/LandingHero.tsx) with `overflow-x-hidden` and responsive action visibility on small touchline devices.
  - Added comprehensive automated Playwright E2E suite ([`e2e/mobile-layout-hardening.spec.ts`](e2e/mobile-layout-hardening.spec.ts)) validating zero horizontal document wobble (`scrollWidth <= innerWidth`), pitch canvas ergonomics, bottom-sheet layouts, touch targets ($\ge 44\text{px}$), and modal interactions across iPhone SE ($375\text{px}$), iPhone 14 ($390\text{px}$), and Galaxy ($360\text{px}$).

## [1.5.2] - 2026-10-25

### Fixed
- **Mobile Header & Secondary Tab Navigation Viewport Width Overflow** ([#30](https://github.com/rossdevereux/subshuffle/issues/30)):
  - Resolved viewport overflow, horizontal wobble, and off-screen user avatar truncation on mobile screens ($\le 768\text{px}$) in [`Navbar.tsx`](client/src/components/Navbar.tsx).
  - Collapsed the header team/fixture breadcrumb on `< md` viewports to display only the active team name with truncation (`max-w-[100px] xs:max-w-[130px] sm:max-w-[160px]`), hiding the fixture segment and breadcrumb arrow separator to leave match details for the match banner.
  - Refactored [`TrialBadge.tsx`](client/src/components/TrialBadge.tsx) across all subscription states (`active`, `past_due`, `expired`, `lifetime`, `trial`) to render as compact icon-only badges on `< sm` viewports while preserving complete tooltips, tap actions, and desktop full labels.
  - Moved the TrialBadge into the right-hand action container alongside UserMenu with `shrink-0`, ensuring the Coach Profile avatar button is permanently visible and never pushed off-screen.
  - Added smooth horizontal touch scrolling (`overflow-x-auto no-scrollbar scroll-smooth`) with `shrink-0 whitespace-nowrap` on all secondary navigation pills and a subtle right-edge gradient cue to indicate scrollable tabs on touch devices.
  - Added automated Playwright test suite in [`navbar-navigation.spec.ts`](e2e/navbar-navigation.spec.ts) validating touch targets ($\ge 44\text{px}$), avatar menu positioning, scrollable tab classes, and zero horizontal viewport scroll (`window.innerWidth === document.documentElement.clientWidth`) across iPhone ($375\text{px}$, $390\text{px}$), Android ($360\text{px}$, $412\text{px}$), and iPad ($768\text{px}$, $820\text{px}$).

## [1.5.1] - 2026-10-24

### Fixed
- **Season Presentation & Awards Sheet Print Preview Dark Page Removal** ([#26](https://github.com/rossdevereux/subshuffle/issues/26)):
  - Fixed an issue where the print/PDF preview generated an initial full-height solid dark page before the white presentation sheet.
  - Added `@media print` rules in [`index.css`](client/src/index.css) to completely hide `#root` (`display: none !important`) when official portalled print modals (`#awards-sheet-modal`, `.official-print-modal`) are active, eliminating unwanted DOM heights, screen-layout wrappers, and dark background fills.
  - Portalled both [`PrintPresentationCard.tsx`](client/src/components/PrintPresentationCard.tsx) and [`PrintMatchSheet.tsx`](client/src/components/PrintMatchSheet.tsx) to `document.body` and set body isolation classes (`print-awards-open`, `print-match-open`) during print preview.
  - Guarded `window.addEventListener('beforeprint')` in [`RootLayout.tsx`](client/src/RootLayout.tsx) to prevent accidentally mounting `PrintMatchSheet` when a dedicated awards sheet or dialog is already being printed or when not on matchday routes.
  - Neutralized container min-heights (`.min-h-screen { min-height: auto !important; }`) and forced background color resets to prevent blank screen print breaks.

## [1.5.0] - 2026-10-24

### Added
- **Continuous Lineups Across Period Breaks & In-Game Rolling Substitutions** ([#25](https://github.com/rossdevereux/subshuffle/issues/25)):
  - Added `subTimingMode` (`'at_breaks' | 'in_game_rolling' | 'hybrid'`), `preserveLineupAcrossBreaks`, and `midPeriodSubIntervalMinutes` settings to `TeamSettings` and `Fixture`.
  - Configurable rotation timing controls in [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx), squad creation in [`TeamManager.tsx`](client/src/components/TeamManager.tsx), and per-fixture overrides in [`EditFixtureModal.tsx`](client/src/components/EditFixtureModal.tsx) with multilingual translations.
  - Lineup continuity algorithm in [`rotationService.ts`](server/src/services/rotationService.ts) ensuring that when `preserveLineupAcrossBreaks` is active, active pitch players are carried across period boundaries rather than shuffling players off the pitch at breaks.
  - Automatic generation of `plannedInGameSubs` with Fair Play pro-rated playing time calculations for halves and rolling substitution matches.
  - Formatted WhatsApp announcement additions highlighting planned mid-period rolling subs for parents and coaches.
  - Touchline live match experience in [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) with period continuity alerts, scheduled mid-game substitution prompts with 1-tap execution, and automated audio whistle notifications.
  - Official printable referee match sheet update in [`PrintMatchSheet.tsx`](client/src/components/PrintMatchSheet.tsx) displaying a dedicated Planned Mid-Period Rolling Substitutions schedule with pro-rated playing times.

### Fixed
- **Season Presentation & Awards Sheet Print & PDF Export** ([#26](https://github.com/rossdevereux/subshuffle/issues/26)):
  - Fixed blank/black page rendering when clicking "Print / Save PDF" on the Season Presentation & Awards Sheet dialog.
  - Portalled [`PrintPresentationCard.tsx`](client/src/components/PrintPresentationCard.tsx) directly to `document.body` with `id="awards-sheet-modal"` to prevent ancestor overflow and layout clipping during print.
  - Implemented print-specific `@media print` rules in [`index.css`](client/src/index.css) forcing pure white background, dark high-contrast slate typography (`#0f172a`), hairline card borders (`#cbd5e1`), and page break avoidance.
  - Hid screen action buttons (`Print / Save PDF` and close `✕`) via `print:hidden` and `no-print` classes.
- **Team & Match Settings Viewport Overflow & Sticky Action Footer** ([#29](https://github.com/rossdevereux/subshuffle/issues/29)):
  - Refactored [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx) into a 3-part flexbox layout with fixed header, scrollable body (`overflow-y-auto`, `overscroll-contain`), and sticky action footer (`bg-slate-900/95`, `backdrop-blur-sm`).
  - Added `max-h-[90vh]` and `flex flex-col` constraints to ensure the modal never overflows past the screen fold on smaller screens or mobile viewports.
  - Pinned "Save Changes" and "Cancel" buttons in the sticky footer connected to the settings form via HTML5 `form="settings-form"`, ensuring save actions are always accessible without scrolling.
  - Added automated Playwright test suite `e2e/settings-modal-overflow.spec.ts` verifying layout behavior across mobile ($390 \times 844$), laptop ($1366 \times 768$), and desktop ($1920 \times 1080$) viewports.

## [1.4.0] - 2026-10-24

### Added
- **Firebase Performance Monitoring & Custom Matchday Workflows Traces** ([#24](https://github.com/rossdevereux/subshuffle/issues/24)):
  - Initialized Firebase Performance SDK (`getPerformance`, `trace`) safely in [`firebase.ts`](client/src/firebase.ts) with environment gating (`PROD || VITE_ENABLE_PERF === 'true'`) ensuring zero overhead in test, SSR, and development environments.
  - Automatic collection of Core Web Vitals (FCP, FID, LCP, CLS, INP) and `/api/**` network request durations via Firebase Performance browser instrumentation.
  - Created performance utility [`performance.ts`](client/src/utils/performance.ts) providing `startTrace` and `runWithTrace` helpers with custom attributes, metrics, and developer console benchmarking when `VITE_DEBUG_PERF` is active.
  - Implemented custom matchday benchmark traces:
    - `auto_rotation_calc`: Benchmarks auto-rotation computation and fixture update durations in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx).
    - `team_dashboard_fetch`: Benchmarks season statistics summary fetching and local storage caching with `scorers_count` and `potm_count` metrics in [`dashboardApi.ts`](client/src/utils/dashboardApi.ts).
    - `roster_csv_parse`: Benchmarks CSV upload parsing with `parsed_player_count` metric in [`CSVImportModal.tsx`](client/src/components/squad/CSVImportModal.tsx).
    - `live_sub_execution`: Benchmarks tactical in-game sideline substitutions and live event logging in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx).
    - `live_emergency_rebalance`: Benchmarks emergency mid-match player departure call-offs and remaining period rebalancing in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx).
- **Firebase Google Analytics (GA4) Integration & Custom Matchday Telemetry** ([#23](https://github.com/rossdevereux/subshuffle/issues/23)):
  - Integrated Firebase Analytics SDK (`getAnalytics`, `isSupported`) safely with environment gating (`VITE_FIREBASE_MEASUREMENT_ID`, `VITE_ENABLE_ANALYTICS`, `VITE_DEBUG_ANALYTICS`) in [`firebase.ts`](client/src/firebase.ts) to guarantee zero overhead and zero errors in test/offline/headless environments.
  - Implemented strongly typed analytics event dispatcher [`analytics.ts`](client/src/utils/analytics.ts) with full type definitions for core grassroots coaching events:
    - `lineup_auto_balanced`: Tracks auto-rotation engine runs across period counts, durations, and squad sizes in [`RootLayout.tsx`](client/src/RootLayout.tsx).
    - `live_match_started`: Tracks touchline live match stopwatch initiation in [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx).
    - `live_substitution`: Tracks tactical sideline substitutions in [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) and emergency departures in [`EmergencyDepartureModal.tsx`](client/src/components/EmergencyDepartureModal.tsx).
    - `match_completed`: Tracks finalized match scores, opponent details, and goalscorer counts in [`ScoreScorersModal.tsx`](client/src/components/ScoreScorersModal.tsx).
    - `whatsapp_export_copied`: Tracks team announcement copies and external WhatsApp app launches in [`WhatsAppExportModal.tsx`](client/src/components/WhatsAppExportModal.tsx).
    - `print_sheet_opened`: Tracks official referee PDF team sheet views in [`PrintMatchSheet.tsx`](client/src/components/PrintMatchSheet.tsx) and end-of-season award certificates in [`PrintPresentationCard.tsx`](client/src/components/PrintPresentationCard.tsx).
    - `paywall_viewed`: Tracks subscription upgrade modal impressions from navigation badges in [`TrialBadge.tsx`](client/src/components/TrialBadge.tsx) and [`PaywallModal.tsx`](client/src/components/PaywallModal.tsx).
    - `trial_upgrade_clicked`: Tracks Stripe Checkout plan upgrade clicks in [`PaywallModal.tsx`](client/src/components/PaywallModal.tsx).
    - `team_created`: Tracks new squad creations and age formats in [`TeamManager.tsx`](client/src/components/TeamManager.tsx).
    - `csv_import_completed`: Tracks bulk player imports in [`CSVImportModal.tsx`](client/src/components/squad/CSVImportModal.tsx).
    - `page_view`: Tracks Single Page App (SPA) route navigation in [`RootLayout.tsx`](client/src/RootLayout.tsx).
- **Realistic Grassroots Coach End-to-End (E2E) Journey Test Suite** (`e2e/journeys/`):
  - Implemented 5 comprehensive Playwright user journey specs simulating realistic grassroots volunteer coach workflows on desktop (`1280x800`) and mobile touchline viewports (`390x844`):
    - `e2e/journeys/onboarding-and-squad.spec.ts`: Coach onboarding, team format configuration (FA U10 7v7, 10 squad cap, 4 quarters of 12.5m, 50% target), player creation with role badges & fixed GK locking, holiday blackout date assignment, and CSV bulk roster import.
    - `e2e/journeys/match-planning.spec.ts`: Weekend fixture scheduling ("vs Tadley Gladiators"), automatic exclusion of holiday players from selection, 4-quarter auto-rotation balancing, touchline player swapping, and formatted WhatsApp announcement copying & clipboard validation.
    - `e2e/journeys/live-matchday-touchline.spec.ts`: Pitchside live match touchline interface, outdoor match stopwatch running timer, tactical 1-tap sideline substitutions with live sub event log recording, mid-match injury departure call-off with automatic dynamic rebalancing, live home goal scoring, goal attribution to Jack (#9), and final whistle match completion locking the 1-0 score.
    - `e2e/journeys/fairplay-audit.spec.ts`: Post-match cumulative playing time math, call-off minute pro-ration for injured players, healthy player ~25+ minute equity parity, green compliance indicators (>50%), and Team Dashboard season KPI updates (1 Win, 1 Clean Sheet, Jack top scorer with 1 goal).
    - `e2e/journeys/team-isolation.spec.ts`: Strict multi-tenant club boundary testing across secondary team creation ("Cold Ash Hawks U9"), empty squad and fixtures assertions, zero player leakage, and complete restoration of 13 players and match data upon switching back.
  - Implemented reusable test helpers [`e2e/helpers/auth.ts`](e2e/helpers/auth.ts) (simulated coach session bypassing third-party OAuth popups), [`e2e/helpers/selectors.ts`](e2e/helpers/selectors.ts) (semantic ARIA and test-id selectors), and [`e2e/helpers/squad.ts`](e2e/helpers/squad.ts) (`setupTestTeamAndSquad` for deterministic test isolation).

### Fixed
- Fixed player creation in [`server/src/routes/api.ts`](server/src/routes/api.ts) where `isFixedPosition` and `fixedPosition` were omitted when saving new players via `POST /api/players` and `POST /api/players/bulk`, restoring goalkeeper rotation locks.
- Fixed match status transition in [`ScoreScorersModal.tsx`](client/src/components/ScoreScorersModal.tsx) and [`server/src/routes/api.ts`](server/src/routes/api.ts) ensuring non-live score saves from `In Progress` status cleanly transition to `Completed`.
- Added fractional minute support (`step="any"` and `parseFloat`) for fixture period duration inputs in [`FixtureManager.tsx`](client/src/components/FixtureManager.tsx) and [`EditFixtureModal.tsx`](client/src/components/EditFixtureModal.tsx) to accommodate FA youth quarter durations (e.g., 12.5m).
- Added scrollable `max-h-80 overflow-y-auto` to team switcher dropdown menu in [`Navbar.tsx`](client/src/components/Navbar.tsx) to handle clubs with many teams cleanly without viewport overflow.
- Added `data-testid="player-card-<name>"` to player cards in [`SquadManager.tsx`](client/src/components/SquadManager.tsx) for deterministic test targeting.

## [1.3.0] - 2026-10-24

### Added
- **Comprehensive Team Dashboard, Season Leaderboards & Presentation Awards** ([#17](https://github.com/rossdevereux/subshuffle/issues/17)):
  - Built backend season aggregation service [`server/src/services/dashboardService.ts`](server/src/services/dashboardService.ts) calculating season KPIs (W/D/L record, win rate, goals for/against/diff, clean sheet rate, squad equity score, attendance rate), Golden Boot leaderboard, Player of the Match honors, defensive wall contributions, positional versatility distributions, designated GK coverage, and milestone badges.
  - Implemented secure API endpoint `GET /api/teams/:id/dashboard-summary` with team access control, caching in [`server/src/db/storage.ts`](server/src/db/storage.ts), and cache invalidation on player and fixture mutations.
  - Created interactive frontend dashboard [`TeamDashboardView.tsx`](client/src/components/TeamDashboardView.tsx) and page [`TeamDashboardPage.tsx`](client/src/pages/TeamDashboardPage.tsx) featuring responsive KPI ribbons, Golden Boot goal scoring leaderboards with hat-trick detection, Player of the Match tracker, The Wall defensive recognition (crediting clean sheets on pitch and defensive minutes equally alongside attackers), and positional versatility breakdown with multi-segment stacked progress bars.
  - Implemented official Presentation Day Awards Certificate modal [`PrintPresentationCard.tsx`](client/src/components/PrintPresentationCard.tsx) enabling coaches to generate and print end-of-season awards certificates or PDF summaries for presentation nights.
  - Registered `/team-dashboard` (and `/dashboard` alias) route in [`router.tsx`](client/src/router.tsx), added Dashboard tab in [`Navbar.tsx`](client/src/components/Navbar.tsx), updated navigation context in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx), and added cross-navigation from [`FairPlayStats.tsx`](client/src/components/FairPlayStats.tsx).
  - Added localized strings for Dashboard navigation in [`en.ts`](client/src/locales/en.ts), [`es.ts`](client/src/locales/es.ts), [`fr.ts`](client/src/locales/fr.ts), and [`de.ts`](client/src/locales/de.ts).
  - Added comprehensive backend test suite [`server/src/tests/dashboardService.test.ts`](server/src/tests/dashboardService.test.ts) covering KPIs, Golden Boot, POTM, defensive metrics, versatility, milestones, and cross-team data scoping.
- **Stripe Billing & Subscriptions Setup Documentation**:
  - Added dedicated configuration and architecture guide in [`README.md`](README.md) covering Stripe Checkout, Stripe Customer Portal, webhook secret configuration, Stripe CLI local testing, and Cloud Run production secrets.
  - Documented `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in [`server/.env.example`](server/.env.example) and the environment configuration section.

## [1.2.0] - 2026-10-24

### Added
- **Comprehensive Coach User Guide & In-App Documentation Viewer** ([#22](https://github.com/rossdevereux/subshuffle/issues/22)):
  - Authored a comprehensive grassroots coach handbook [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) covering club setup, squad management, FA match rules, auto-rotation engines, live match stopwatches, mid-match emergency rebalancing, post-match fair-play analytics, administration roles, and pricing.
  - Implemented responsive in-app documentation reader [`GuidePage.tsx`](client/src/pages/GuidePage.tsx) accessible at `/guide` with raw markdown import, sticky Table of Contents sidebar, real-time topic search filter, heading anchor resolution, and print/share actions.
  - Integrated `/guide` route into [`router.tsx`](client/src/router.tsx), public routes whitelist in [`RootLayout.tsx`](client/src/RootLayout.tsx), top navigation in [`Navbar.tsx`](client/src/components/Navbar.tsx), public navigation in [`PublicNav.tsx`](client/src/components/PublicNav.tsx), and user profile dropdown in [`UserMenu.tsx`](client/src/components/UserMenu.tsx).
  - Established persistent agent rules in [`.agents/rules/documentation.md`](.agents/rules/documentation.md), [`.antigravity/rules/documentation.md`](.antigravity/rules/documentation.md), and [`AGENTS.md`](AGENTS.md) mandating continuous synchronization between features, user guide, and changelogs.
  - Added documentation verification linter [`scripts/verify-docs.ts`](scripts/verify-docs.ts) and `"lint:docs"` npm script enforcing non-emptiness, anchor integrity, and core feature keyword presence.
- **Complimentary "Free for Life" Status & Backend Subscription Management**:
  - Added `'free_for_life'` to `SubscriptionTier` and `'lifetime'` to `SubscriptionStatus` across [`shared/types.ts`](shared/types.ts), [`server/src/types.ts`](server/src/types.ts), and [`client/src/types.ts`](client/src/types.ts).
  - Implemented `PUT /api/admin/users/:uid/subscription` in [`server/src/routes/admin.ts`](server/src/routes/admin.ts) allowing Club Owners to grant `free_for_life` or update subscription tiers for individual users, with immediate Firebase custom token claims syncing (`subscriptionStatus`, `subscriptionTier`).
  - Updated entitlement check `isSubscriptionActive` and fast path claims verification in [`server/src/middleware/requireActiveSubscription.ts`](server/src/middleware/requireActiveSubscription.ts) granting perpetual write access with zero lockout or trial expiry.
  - Enhanced Admin Portal [`AdminUsersTab.tsx`](client/src/components/admin/AdminUsersTab.tsx) with a "Free for Life" KPI counter, subscription status pills, and dropdown selectors to update user subscriptions on the fly.
  - Added `👑 Free for Life` presentation badges and banners across [`TrialBadge.tsx`](client/src/components/TrialBadge.tsx), [`PaywallModal.tsx`](client/src/components/PaywallModal.tsx), and [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx).
- **Free Trial Lifecycle, Subscription Paywall & Stripe Billing Integration** ([#6](https://github.com/rossdevereux/subshuffle/issues/6)):
  - Added `UserSubscription`, `SubscriptionTier`, and `SubscriptionStatus` data models across [`shared/types.ts`](shared/types.ts), [`server/src/types.ts`](server/src/types.ts), and [`client/src/types.ts`](client/src/types.ts).
  - Implemented automatic credit-card-free 30-day trial provisioning upon registration in [`server/src/db/storage.ts`](server/src/db/storage.ts) with zero-lookup Firebase custom claims syncing (`subscriptionStatus`, `subscriptionTier`) in [`server/src/auth/claims.ts`](server/src/auth/claims.ts).
  - Built Stripe billing router [`server/src/routes/billing.ts`](server/src/routes/billing.ts) supporting Stripe Checkout session generation (`POST /api/billing/create-checkout-session`), Stripe Customer Portal sessions (`POST /api/billing/create-portal-session`), subscription status retrieval (`GET /api/billing/subscription`), and raw-body Stripe webhook signature verification (`POST /api/billing/webhook`) handling checkout completions, plan updates, deletions, and payment failures.
  - Added feature gating middleware [`server/src/middleware/requireActiveSubscription.ts`](server/src/middleware/requireActiveSubscription.ts) gating active match planning, live rotations, and fixture creation with `402 Payment Required` (`{ code: 'TRIAL_EXPIRED' }`) while strictly preserving full read-only and export access for past matches, stats, and PDF downloads (no hostage data policy).
  - Built navigation trial status badge [`TrialBadge.tsx`](client/src/components/TrialBadge.tsx) displaying dynamic trial countdown with color cues (green for >5 days, amber for ≤3 days, red for expired) and upgrade prompts.
  - Implemented paywall modal [`PaywallModal.tsx`](client/src/components/PaywallModal.tsx) with transparent plan comparisons and value propositions.
  - Added dedicated "Billing & Plan" management tab inside user settings modal [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx) and "Manage Subscription" option in [`UserMenu.tsx`](client/src/components/UserMenu.tsx).
  - Integrated paywall interception and subscription state into [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) and mounted modal in [`GlobalModals.tsx`](client/src/components/GlobalModals.tsx).
  - Added comprehensive test suite in [`server/src/tests/stripeBilling.test.ts`](server/src/tests/stripeBilling.test.ts) covering trial provisioning, entitlement calculation, 402 paywall middleware enforcement, checkout sessions, webhook processing, and admin lifetime grants.

### Changed
- **Grassroots Pricing Infrastructure Cost Recovery**:
  - Adjusted subscription catalog in [`server/src/routes/billing.ts`](server/src/routes/billing.ts) to **£1.50/month** (`unitAmount: 150`) and **£15.00/year** (`unitAmount: 1500`, ~£1.25/mo) strictly to cover cloud server, database, and infrastructure costs.
  - Updated plan presentation and upgrade buttons in [`PaywallModal.tsx`](client/src/components/PaywallModal.tsx) and [`SettingsModal.tsx`](client/src/components/SettingsModal.tsx).

## [1.1.9] - 2026-10-24

### Added
- **Dynamic Sub Rebalancer for Mid-Match Injuries & Early Departures** ([#18](https://github.com/rossdevereux/subshuffle/issues/18)):
  - Added `EarlyDeparture` model and `earlyDepartures?: EarlyDeparture[]` on `Fixture` across [`shared/types.ts`](shared/types.ts), [`server/src/types.ts`](server/src/types.ts), and [`client/src/types.ts`](client/src/types.ts) tracking exact period, minute, match minute, reason, replacement sub, and pro-rated minutes.
  - Implemented dynamic sub rebalancer engine `rebalanceRemainingPeriods(...)` in [`server/src/services/rotationService.ts`](server/src/services/rotationService.ts) to instantly swap injured on-pitch players with a selected bench sub, lock departed players out of all subsequent periods, and redistribute remaining quarters/halves across active squad members prioritizing lowest-minute players to maintain the FA 50%+ rule.
  - Added dedicated endpoint `POST /api/fixtures/:id/early-departure` in [`server/src/routes/api.ts`](server/src/routes/api.ts) persisting early departure records, rebalanced squads, and timestamped audit logs in `liveMatchState.subLog`.
  - Created touchline emergency prompt modal [`EmergencyDepartureModal.tsx`](client/src/components/EmergencyDepartureModal.tsx) with reason selectors, minute sliders defaulting to the live match stopwatch, immediate bench substitute selection with player playtime stats, and rebalance guarantee summaries.
  - Integrated "Injured / Left Early" touchline action buttons into [`PitchView.tsx`](client/src/components/PitchView.tsx), [`BenchView.tsx`](client/src/components/BenchView.tsx), and [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx), plus a mid-match departures list and pitch badge indicators.
  - Updated `calculateMatchStats` in [`server/src/services/rotationService.ts`](server/src/services/rotationService.ts) and [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) along with `applyFixtureMinutes` in [`server/src/db/storage.ts`](server/src/db/storage.ts) to freeze departed players' logged match minutes at their exact exit minute.
  - Added comprehensive test suite in [`server/src/tests/dynamicSubRebalancer.test.ts`](server/src/tests/dynamicSubRebalancer.test.ts).

## [1.1.8] - 2026-10-18

### Fixed
- **Service Worker Cache PUT Non-GET Request Error**:
  - Guarded against unsupported non-GET HTTP methods in [`client/public/sw.js`](client/public/sw.js) to resolve `TypeError: Failed to execute 'put' on 'Cache': Request method 'POST' is unsupported` when executing POST, PUT, or DELETE operations (e.g. Firebase Auth sign-ins, match updates, external APIs).
  - Restricted service worker interception exclusively to same-origin assets and Google Fonts, ensuring third-party APIs bypass cache operations.
  - Added `.catch(...)` error handlers on all `cache.put(...)` invocations and incremented cache storage to `subshuffle-offline-v4`.

### Changed
- **Optimised Live Match Status Polling & Heartbeat** ([#16](https://github.com/rossdevereux/subshuffle/issues/16)):
  - Added minimal runtime status endpoint `GET /api/fixtures/:id/live-status` in [`server/src/routes/api.ts`](server/src/routes/api.ts) delivering match state (`status`, `period`, `homeScore`, `awayScore`, `periodStartedAt`, `version`, `updatedAt`) in under 150 bytes uncompressed payload size.
  - Implemented HTTP conditional request handling via `ETag` (`W/"<id>-<version>-<timestamp>"`) returning `304 Not Modified` with empty body (0 bytes) whenever fixture state has not mutated.
  - Added Edge CDN and browser caching header `Cache-Control: public, max-age=1, s-maxage=3, stale-while-revalidate=2` and exposed `ETag` via CORS in [`server/src/index.ts`](server/src/index.ts).
  - Configured Express server response compression threshold to 256 bytes (`compression({ threshold: 256 })`) in [`server/src/index.ts`](server/src/index.ts).
  - Implemented monotonic `version` increment and `updatedAt` timestamp tracking in `saveFixture` in [`server/src/db/storage.ts`](server/src/db/storage.ts).
  - Created client polling hook [`useLiveMatchStatus`](client/src/hooks/useLiveMatchStatus.ts) with adaptive polling intervals (5s during active live matches, 30s during half-time/pre-match, stops on match completion), Page Visibility API listeners that pause polling on locked screens or hidden tabs, and persistent ETag header passing.
  - Integrated `useLiveMatchStatus` into [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx), replacing high-overhead full fixture polling.
  - Added unit test suite in [`server/src/tests/liveMatchStatusPolling.test.ts`](server/src/tests/liveMatchStatusPolling.test.ts) and Playwright E2E suite in [`e2e/live-status-polling.spec.ts`](e2e/live-status-polling.spec.ts).

## [1.1.7] - 2026-10-18

### Fixed
- **Fair Play & Minutes Cumulative Match Tracking** ([#15](https://github.com/rossdevereux/subshuffle/issues/15)):
  - Added `creditedMinutes?: Record<string, number>` to `Fixture` across [`shared/types.ts`](shared/types.ts), [`server/src/types.ts`](server/src/types.ts), and [`client/src/types.ts`](client/src/types.ts) to track credited match minutes idempotently per player and prevent duplicate increments.
  - Implemented `applyFixtureMinutes(fixture)` in [`server/src/db/storage.ts`](server/src/db/storage.ts) to automatically calculate minute and appearance deltas when fixtures are saved via `updatePostMatchRecording`, `updateFixtureScore`, `updateFixture`, or removed via `deleteFixture`, updating each player's `totalMinutesPlayed` and `matchesPlayed` in storage.
  - Updated API endpoints `PUT /api/fixtures/:id/post-match` and `PUT /api/fixtures/:id/score` in [`server/src/routes/api.ts`](server/src/routes/api.ts) to return updated player records (`updatedPlayers`).
  - Enhanced [`FairPlayStats.tsx`](client/src/components/FairPlayStats.tsx) and [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) to inspect recorded match time (`postMatchRecording` and `creditedMinutes`) alongside period lineups, calculating dynamic team available minutes and real-time player game time percentages without requiring page reloads.
  - Updated [`SeasonFairPlayView.tsx`](client/src/components/fairplay/SeasonFairPlayView.tsx) to display exact game time percentages and dynamic playtime balance badges (`Balanced` vs `Below Target (X%)`).
  - Added unit test suite in [`server/src/tests/fairPlayMinutes.test.ts`](server/src/tests/fairPlayMinutes.test.ts) and Playwright E2E suite in [`e2e/fair-play-minutes.spec.ts`](e2e/fair-play-minutes.spec.ts).

## [1.1.6] - 2026-10-18

### Added
- **Live Match State Machine & Synchronised Stopwatch Persistence** ([#14](https://github.com/rossdevereux/subshuffle/issues/14)):
  - Added `LiveMatchState`, `LiveMatchPeriodTimer`, and `LiveMatchSubLogEntry` data models on `Fixture` in [`client/src/types.ts`](client/src/types.ts) and [`server/src/types.ts`](server/src/types.ts).
  - Implemented `updateLiveMatchState(fixtureId, liveMatchState)` in [`server/src/db/storage.ts`](server/src/db/storage.ts) and registered API endpoint `PUT /api/fixtures/:id/live-state` in [`server/src/routes/api.ts`](server/src/routes/api.ts), persisting current period, startedAt timestamp, accumulated elapsed seconds, and in-match substitution logs to Firestore and local storage.
  - Re-architected [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx) and [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) to deterministically derive live elapsed time from `startedAt` timestamps across all devices, ensuring resilience against page reloads, browser app switching, or device shutdowns pitchside.
  - Added `executeLiveSubstitution(offPlayerId, onPlayerId, targetPosition)` in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) to immediately execute and persist sideline substitutions and update the live substitution log timeline without requiring post-match commits.
  - Implemented multi-device background polling in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) for active live matches, keeping remote assistant coaches and viewers in lockstep sync.
  - Added unit test suite in [`server/src/tests/liveMatchState.test.ts`](server/src/tests/liveMatchState.test.ts) and Playwright E2E suite in [`e2e/live-match-persistence.spec.ts`](e2e/live-match-persistence.spec.ts) covering reload resilience, stopwatch continuity, and sideline substitution persistence.

## [1.1.5] - 2026-10-18

### Added
- **Immutable User ID Resolution for Team Sharing**:
  - Enhanced team sharing (`POST /api/teams/:id/share`) in [`server/src/routes/api.ts`](server/src/routes/api.ts) to resolve recipient emails to their immutable Firebase Auth `uid` via `getAuth().getUserByEmail` (with fallback to existing registered users) and store the permanent `userId` in `team.sharedWith` and structured `team.sharedMembers`.
  - Added `pendingInvites: string[]` on `Team` model in [`server/src/types.ts`](server/src/types.ts) and [`client/src/types.ts`](client/src/types.ts) for invited coaches who have not registered an account yet.
  - Implemented automatic invite claiming via `claimPendingInvites(userId, email)` in [`server/src/db/storage.ts`](server/src/db/storage.ts) during team retrieval (`GET /api/teams`), converting pending email invites to linked `userId` entries upon first user registration or sign-in.
  - Added team unsharing endpoint (`DELETE /api/teams/:id/share/:memberIdOrEmail`) and context action `unshareTeam` in [`client/src/context/MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx).
  - Added shared coaches list with status badges (`Linked UID` vs `Pending`) and access revocation controls in [`TeamManager.tsx`](client/src/components/TeamManager.tsx).
  - Added unit test coverage in [`server/src/tests/teamAdminVisibility.test.ts`](server/src/tests/teamAdminVisibility.test.ts) verifying immutable `userId` access retention across email changes, pending invite claiming, and unsharing access revocation.

## [1.1.4] - 2026-10-18

### Added
- **Application-Wide Internationalisation Coverage (i18n)** ([#7](https://github.com/rossdevereux/subshuffle/issues/7)):
  - Expanded comprehensive locale translation schemas across English (`en`), Spanish (`es`), French (`fr`), and German (`de`) in [`client/src/locales/`](client/src/locales/).
  - Wired full translation dictionaries (`t(...)`) into all core matchday, squad, and public views:
    - Tactical Pitch & Substitutes: [`PitchView.tsx`](client/src/components/PitchView.tsx) and [`BenchView.tsx`](client/src/components/BenchView.tsx).
    - Squad Roster & Availability: [`SquadManager.tsx`](client/src/components/SquadManager.tsx).
    - Match Rotation Matrix: [`RotationMatrix.tsx`](client/src/components/RotationMatrix.tsx).
    - Team Management & Assistant Coach Invites: [`TeamManager.tsx`](client/src/components/TeamManager.tsx).
    - Matchdays & Logistics: [`FixtureManager.tsx`](client/src/components/FixtureManager.tsx).
    - Fair Play & Playing Time Analytics: [`FairPlayStats.tsx`](client/src/components/FairPlayStats.tsx).
    - Youth Substitution Calculator: [`CalculatorPage.tsx`](client/src/pages/CalculatorPage.tsx).
    - Modals & Pitchside Exports: [`WhatsAppExportModal.tsx`](client/src/components/WhatsAppExportModal.tsx), [`ScoreScorersModal.tsx`](client/src/components/ScoreScorersModal.tsx), [`SuggestedSubsModal.tsx`](client/src/components/SuggestedSubsModal.tsx), [`PrintMatchSheet.tsx`](client/src/components/PrintMatchSheet.tsx), and [`AuthModal.tsx`](client/src/components/auth/AuthModal.tsx).

### Fixed
- **Multi-Team Data Isolation & Cross-Team Leakage Prevention** ([#13](https://github.com/rossdevereux/subshuffle/issues/13)):
  - Enforced mandatory `teamId: string` across client and server entity models for `Player` and `Fixture` in [`client/src/types.ts`](client/src/types.ts) and [`server/src/types.ts`](server/src/types.ts).
  - Updated backend API validation in [`server/src/routes/api.ts`](server/src/routes/api.ts) (`POST /api/players`, `POST /api/fixtures`, `POST /api/players/bulk`) to reject requests missing `teamId` with HTTP 400.
  - Hardened `GET /api/players` and `GET /api/fixtures` to filter strictly by `teamId`.
  - Fixed client-side state caching in [`client/src/context/MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx): `setActiveTeamId` now immediately flushes previous team players, fixtures, and period states upon team switch, and `refreshTeamData` no longer ignores empty arrays (`[]`) returned for secondary or newly created teams.
  - Configured Firestore Security Rules in [`firestore.rules`](firestore.rules) and registered in [`firebase.json`](firebase.json) to restrict read/write access for `players` and `fixtures` strictly to users with authorized team ownership or shared coach access.
  - Added full test suite in [`server/src/tests/teamDataIsolation.test.ts`](server/src/tests/teamDataIsolation.test.ts) and Playwright E2E suite in [`e2e/team-data-isolation.spec.ts`](e2e/team-data-isolation.spec.ts) covering team data scoping, sequential team switching, 400 validation for missing `teamId`, and secondary team empty state isolation.
- **Authentication Dialog Viewport & Sizing**:
  - Teleported [`AuthModal.tsx`](client/src/components/auth/AuthModal.tsx) directly to `document.body` via React Portals (`createPortal`), preventing ancestor `backdrop-blur-xl` and header bounding constraints from clipping modal height to 64px.
  - Expanded dialog layout, input fields (`py-3 sm:py-3.5`, `text-sm sm:text-base`), and buttons (`min-h-[50px]`) for touch-friendly mobile interaction and high-contrast desktop readability.
  - Added `variant="hero"` and `variant="card"` options in [`AuthButton.tsx`](client/src/components/AuthButton.tsx) and updated [`LandingHero.tsx`](client/src/components/LandingHero.tsx) to provide prominent, full-sized call-to-action buttons.

## [1.1.3] - 2026-10-18

### Added
- **Technical SEO, Robots & Sitemap**:
  - Added crawl-optimized [`robots.txt`](client/public/robots.txt) allowing public indexable routes (`/`, `/calculator`, `/features`, `/rules`) and disallowing internal authenticated matchday routes ([#11](https://github.com/rossdevereux/subshuffle/issues/11)).
  - Generated XML sitemap [`sitemap.xml`](client/public/sitemap.xml) with public page priorities, change frequencies, and publication timestamps ([#11](https://github.com/rossdevereux/subshuffle/issues/11)).
  - Added Schema.org structured data (JSON-LD) for `SoftwareApplication` (SportsApplication with free tier definitions) and `FAQPage` in [`index.html`](client/index.html).
- **Open Graph & Twitter Social Sharing Cards**:
  - Integrated Open Graph (`og:*`) and Twitter Card (`summary_large_image`) metadata in [`index.html`](client/index.html) optimized for WhatsApp, iMessage, Facebook, and Twitter link unfurling ([#11](https://github.com/rossdevereux/subshuffle/issues/11)).
  - Created 1200×630px social card preview image asset [`og-preview.png`](client/public/og-preview.png) and compressed mobile companion [`og-preview.jpg`](client/public/og-preview.jpg).
- **Public Equal Playing Time & Sub Rotation Calculator (`/calculator`)**:
  - Implemented client-side interactive rotation calculator [`CalculatorPage.tsx`](client/src/pages/CalculatorPage.tsx) supporting 5v5, 7v7, 9v9, and 11v11 formats, custom match durations, and quarter splits without requiring user sign-in ([#11](https://github.com/rossdevereux/subshuffle/issues/11)).
  - Added period-by-period rotation matrix simulation and one-click WhatsApp rotation summary export.
- **Email/Password & Facebook Authentication**:
  - Introduced unified multi-provider authentication dialog [`AuthModal.tsx`](client/src/components/auth/AuthModal.tsx) supporting Google Sign-In, Facebook Login, and Email/Password credentials with password confirmation and password reset dispatch ([#12](https://github.com/rossdevereux/subshuffle/issues/12)).
  - Implemented centralized authentication service [`auth.ts`](client/src/services/auth.ts) encapsulating `signInWithGoogle`, `signInWithFacebook`, `signInWithEmail`, `registerWithEmail`, and `sendPasswordReset` with coach-friendly error mapping and account collision handling (`auth/account-exists-with-different-credential`).
  - Exported configured `FacebookAuthProvider` with `email` and `public_profile` scopes in [`firebase.ts`](client/src/firebase.ts).
  - Integrated `AuthModal` into [`AuthButton.tsx`](client/src/components/AuthButton.tsx) and [`UserMenu.tsx`](client/src/components/UserMenu.tsx).
- **Indexable Grassroots Public Landing Pages**:
  - Added dedicated public features showcase [`FeaturesPage.tsx`](client/src/pages/FeaturesPage.tsx) at `/features`.
  - Added FA youth formats, ball sizes, match timings, and equal playing time reference guide [`RulesPage.tsx`](client/src/pages/RulesPage.tsx) at `/rules`.
  - Added shared responsive header [`PublicNav.tsx`](client/src/components/PublicNav.tsx).

### Changed
- **Production Domain Configuration**:
  - Configured production domain to `https://subshuffle.com` across canonical links, Open Graph, Twitter cards, Schema.org structured data, `robots.txt`, XML sitemap, and WhatsApp clipboard sharing links.
- **Route Code Splitting & Core Web Vitals**:
  - Configured `React.lazy()` route-level code splitting for authenticated dashboard pages in [`router.tsx`](client/src/router.tsx) with custom suspense loader ([#11](https://github.com/rossdevereux/subshuffle/issues/11)).
  - Refactored manual chunk splitting in [`vite.config.ts`](client/vite.config.ts) for `markdown-vendor` and `i18n-vendor`, reducing core client index bundle from 656 KB to 389 KB.
  - Decoupled public routes in [`RootLayout.tsx`](client/src/RootLayout.tsx) from dashboard data loading so public landing pages achieve sub-1.5s mobile LCP.
  - Added preconnect and preload hints for Google Fonts and brand icon in [`index.html`](client/index.html).

## [1.1.2] - 2026-10-18

### Changed
- **Version Alignment**: Synchronized application and workspace package versions to 1.1.2 across root, client, and server workspaces.

## [1.1.1] - 2026-10-17

### Added
- **Coach-Friendly Visual Release Notes (`CHANGELOG.user.md`)**:
  - Introduced standalone user-facing release notes document [`CHANGELOG.user.md`](CHANGELOG.user.md) crafted specifically for grassroots coaches, team managers, and parents with zero code jargon and outcome-oriented summaries ([#10](https://github.com/rossdevereux/subshuffle/issues/10)).
  - Implemented typed release notes utility [`userChangelog.ts`](client/src/utils/userChangelog.ts) with structured TypeScript export `CHANGELOG_DATA` and Vite raw markdown import (`?raw`).
  - Added repository policy rule in [`.agents/rules/changelog.md`](.agents/rules/changelog.md) enforcing synchronous updates between developer `CHANGELOG.md` and user `CHANGELOG.user.md`.

### Changed
- **Markdown-Powered Release Notes Modal ([`ReleaseNotesModal.tsx`](client/src/components/ReleaseNotesModal.tsx))**:
  - Refactored the in-app release notes viewer to render raw Markdown via `react-markdown` and `remark-gfm` with custom Tailwind component styling for `h2` version titles, calendar date pills, coloured category badges (`Added` emerald, `Improved` sky, `Fixed` amber), clean bullet lists, and bright typography ([#10](https://github.com/rossdevereux/subshuffle/issues/10)).
  - Maintained accessibility and real-time search/category filtering without requiring authentication.
- **Menu Bar & Navigation Layout Consolidation**:
  - Replaced sprawling navigation bar header controls with a consolidated Avatar profile menu ([`UserMenu.tsx`](client/src/components/UserMenu.tsx)) encapsulating user details, role badge (`Club Admin`, `Team Coach`, `Member`, `Guest Coach`), language selector with flags (`GB EN`, `ES`, `DE`, `FR`), Team & League Settings, and Sign In / Sign Out actions ([#9](https://github.com/rossdevereux/subshuffle/issues/9)).
  - Combined export and sharing actions into a single `Share / Export ▾` dropdown menu in [`Navbar.tsx`](client/src/components/Navbar.tsx) providing quick access to "WhatsApp Squad Card" and "Print Team Sheet".
  - Consolidated team and match selection into a single breadcrumb selector pill (`[ Team › Match ▾ ]`) with outside-click dismissal to save header space.
  - Relocated pitch-specific controls (*Halves / Match Periods*, *Formation*, and *Auto-Balance*) out of the global navigation bar and into a dedicated pitch controls toolbar directly above the 2D football pitch in [`PitchView.tsx`](client/src/components/PitchView.tsx).
  - Streamlined primary navigation tabs row into an edge-to-edge horizontally scrollable track (`overflow-x-auto no-scrollbar scroll-smooth`) with minimum touch targets of 44×44px, eliminating awkward multi-line menu bar wrapping on mobile and tablet devices.

### Fixed
- **Admin Portal User Provisioning & Invite State**: Corrected user invite payload serialization in [`adminApi.ts`](client/src/utils/adminApi.ts) and immediate UI state update in [`AdminPortal.tsx`](client/src/components/AdminPortal.tsx).

### Removed
- **Duplicate Footer Action Items**: Removed redundant action buttons from the global footer bar (*Print Pitch Sheet*, *Teams & Sharing*, *League Settings*, and *WhatsApp Announcement*) in [`RootLayout.tsx`](client/src/RootLayout.tsx) in favor of the primary navigation tabs and utility controls in the top navbar header ([#8](https://github.com/rossdevereux/subshuffle/issues/8)).

## [1.1.0] - 2026-10-17

### Added
- **Fixture Final Score & Goal Scorers (Live Match & Post-Match Results)**:
  - Added ability to record match scores (Home and Away) and individual goal scorers with player attribution, stoppage time minutes format (e.g. `23`, `45+2`), and own-goal (`OG`) flags ([#4](https://github.com/rossdevereux/subshuffle/issues/4)).
  - Implemented interactive [`ScoreScorersModal.tsx`](client/src/components/ScoreScorersModal.tsx) with score steppers, reactive validation banners preventing goal scorers from exceeding entered score totals, and quick live/final status toggling.
  - Implemented live scoreboard controls and real-time score adjustment buttons inside [`LiveMatchModal.tsx`](client/src/components/LiveMatchModal.tsx).
  - Added prominent score badges and goal scorers breakdown tags on fixture cards in [`FixtureManager.tsx`](client/src/components/FixtureManager.tsx), [`AllFixturesTable.tsx`](client/src/components/AllFixturesTable.tsx), and active match header in [`RootLayout.tsx`](client/src/RootLayout.tsx).
  - Integrated goal metrics into season player fair play and match participation statistics in [`FairPlayStats.tsx`](client/src/components/FairPlayStats.tsx) and [`SeasonFairPlayView.tsx`](client/src/components/fairplay/SeasonFairPlayView.tsx).
  - Added backend endpoint `PUT /api/fixtures/:id/score` in [`api.ts`](server/src/routes/api.ts) and `updateFixtureScore` in [`storage.ts`](server/src/db/storage.ts) with input sanitization and validation rules.
  - Added unit test suite in [`fixtureScore.test.ts`](server/src/tests/fixtureScore.test.ts) and end-to-end tests across Chromium, Mobile, and Tablet viewports in [`fixture-score.spec.ts`](e2e/fixture-score.spec.ts).
- **Application Version & Interactive Changelog View**:
  - Dynamically injected the semver application version from `package.json` into the client build via Vite (`import.meta.env.VITE_APP_VERSION`), accessible via [`version.ts`](client/src/utils/version.ts).
  - Added discrete, accessible version indicator button in the global footer across both the main matchday layout ([`RootLayout.tsx`](client/src/RootLayout.tsx)) and public landing page ([`LandingHero.tsx`](client/src/components/LandingHero.tsx)).
  - Implemented public, mobile-responsive [`ChangelogModal.tsx`](client/src/components/ChangelogModal.tsx) featuring real-time search filtering, category filter chips (*All Updates*, *Features*, *Improvements*, *Bug Fixes*), GitHub issue link references, and keyboard accessibility without requiring authentication.
  - Added backend endpoint `GET /api/changelog` in [`api.ts`](server/src/routes/api.ts) and markdown parsing service [`changelogService.ts`](server/src/services/changelogService.ts) with cache-control headers and resilient client-side offline fallback ([#5](https://github.com/rossdevereux/subshuffle/issues/5)).
  - Added unit test coverage in [`changelogService.test.ts`](server/src/tests/changelogService.test.ts) and end-to-end Playwright tests in [`footer-changelog.spec.ts`](e2e/footer-changelog.spec.ts).
- **GitHub Issue Lifecycle & Release Pipeline Skill**: Added [`github-issue-lifecycle.md`](.antigravity/skills/github-issue-lifecycle.md) providing step-by-step procedures, shell commands, and guardrails for picking up GitHub issues via `gh`, completing issues with closing commits and `CHANGELOG.md` updates, and cutting semantic releases with `package.json` bumping and git tagging.
- **Fixture-Specific Position Locks & Global Unlock Overrides**:
  - Added ability for coaches to lock or unlock player positions on a per-fixture basis while preserving global locking defaults on player profiles (e.g. keep GK locked in goal all match one week, and unlock them to rotate freely the next week).
  - Added matchday lock/unlock toggle and descriptive status badges in the pitch player inspection drawer in [`PitchView.tsx`](client/src/components/PitchView.tsx) indicating whether a player is `🔒 Locked (Profile Default)`, `🔒 Locked for this Match`, or `🔓 Unlocked for this Match (Overrides Profile)`.
  - Added "Matchday Fixed Positions" configuration panel to [`EditFixtureModal.tsx`](client/src/components/EditFixtureModal.tsx) enabling coaches to lock or unlock specific players directly when scheduling or editing fixtures.
  - Added unit test coverage in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts) verifying multi-period goalkeeper rotation when a globally locked goalkeeper is unlocked on a fixture, fixture-level locking of otherwise rotating goalkeepers, and substitution suggestions for unlocked players.
- **Fixed Player Position All Match**:
  - Added support for fixing/locking a player in position for the full match duration (e.g. dedicated goalkeeper or anchor defender with no intention of swapping out) at both player profile level (`isFixedPosition`, `fixedPosition`) and per-fixture level (`fixedPlayerPositions`).
  - Added interactive Lock/Unlock toggle button in the player inspection drawer and lock indicators on pitch player cards in [`PitchView.tsx`](client/src/components/PitchView.tsx).
  - Added "Lock / Fix in Position All Match" toggle and position selector dropdown to [`PlayerFormModal.tsx`](client/src/components/squad/PlayerFormModal.tsx).
  - Added visual lock indicators and fixed role badges in [`SquadManager.tsx`](client/src/components/SquadManager.tsx) and [`RotationMatrix.tsx`](client/src/components/RotationMatrix.tsx).
  - Added fixed player protection banner and clipboard copy annotation to [`SuggestedSubsModal.tsx`](client/src/components/SuggestedSubsModal.tsx).
  - Added dedicated endpoint `PUT /api/fixtures/:id/fixed-positions` in [`api.ts`](server/src/routes/api.ts) for live matchday position lock persistence.
  - Added comprehensive test coverage in [`rotationService.test.ts`](server/src/tests/rotationService.test.ts) validating `getFixedPositionsMap`, multi-period goalkeeper locking, outfield position preservation, and sideline substitution exclusion.
- Standalone offline demo dataset in [`demoData.ts`](client/src/utils/demoData.ts) providing instant sample rosters, formations, and fixtures for unauthenticated or offline demo sessions.

### Changed
- **Fair Rotation Engine & Sideline Substitutions**:
  - Enhanced `getFixedPositionsMap` in [`rotationService.ts`](server/src/services/rotationService.ts) to support fixture-level unlock overrides (`UNLOCKED`, `NONE`, `ROTATE`) that supersede global player profile locking defaults.
  - Enhanced `generateFairRotation` in [`rotationService.ts`](server/src/services/rotationService.ts) to reserve pitch slots across all match periods for fixed players, exclude them from rotation off, and fairly recalculate playing time targets and Hungarian optimal assignments for remaining players.
  - Enhanced `generateSuggestedSubstitutions` and `findBestOutgoingPitchPlayer` in [`rotationService.ts`](server/src/services/rotationService.ts) across all 3 strategies (*Equal Game Time & Unused Subs*, *Positional Match*, and *Rolling Single Sub*) to ensure fixed players are never substituted off while continuing to track their full match minutes.
  - Enhanced `selectMatchdaySquad` in [`rotationService.ts`](server/src/services/rotationService.ts) to guarantee fixed players are prioritized in matchday squad selection.
  - Enhanced [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) with `isPlayerFixed`, `getFixedPlayerPosition`, `toggleFixedPlayerPosition`, and `setFixtureFixedPosition` to synchronize locked positions across all period lineups in real time and persist per-fixture overrides to the server.
- Refactored demo mode entry and user sign-out lifecycle in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx) to provide unified `enterDemoMode()` and `signOutUser()` actions across [`LandingPage.tsx`](client/src/pages/LandingPage.tsx) and [`AuthButton.tsx`](client/src/components/AuthButton.tsx).

### Fixed
- **Team Admin Multi-Tenant Visibility & Access Control**:
  - Ensured authenticated team administrators and coaches only see teams specifically created by them or explicitly shared with them, preventing inadvertent team leakage across different club accounts ([#3](https://github.com/rossdevereux/subshuffle/issues/3)).
  - Eliminated demo seed team leakage (`The Rovers FC (U10s)` and `(U12s)`) into authenticated sessions caused by unauthenticated `localStorage` cache fallback in [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx), scoping cached teams to the authenticated user ID (`subshuffle_cached_teams_${currentUser.uid}`).
  - Enforced strict backend authorization checks in [`storage.ts`](server/src/db/storage.ts) and [`api.ts`](server/src/routes/api.ts) for `GET /api/teams`, `GET/PUT/DELETE /api/teams/:id`, `POST /api/teams/:id/share`, `GET/POST/PUT/DELETE /api/players`, and `GET/POST/PUT/DELETE /api/fixtures`.
  - Added clean empty state display ("No Teams Found", "Create Your First Team") in [`TeamManager.tsx`](client/src/components/TeamManager.tsx) and persistent `+ Create Team` CTA button in [`Navbar.tsx`](client/src/components/Navbar.tsx) when an admin user has no teams configured.
  - Added team ownership and sharing indicator badges ("Your Team", "Created by you", "Shared with You", "Shared with you by <coach>") in [`TeamManager.tsx`](client/src/components/TeamManager.tsx).
  - Added comprehensive backend authorization unit tests in [`teamAdminVisibility.test.ts`](server/src/tests/teamAdminVisibility.test.ts) and multi-viewport end-to-end tests in [`team-admin-visibility.spec.ts`](e2e/team-admin-visibility.spec.ts).
- Fixed pitch player inspection drawer layout and styling in [`PitchView.tsx`](client/src/components/PitchView.tsx): resolved severe horizontal text collision and overlapping badges by separating player profile info, playing time stats, and action buttons into a clean, responsive, multi-tier layout with dedicated actions toolbar.
- Fixed pitch player node click in [`PitchView.tsx`](client/src/components/PitchView.tsx) prematurely activating swap mode, which previously suppressed the player inspection drawer from opening. Clicking any pitch node now smoothly opens the inspection drawer with matchday lock/unlock controls, stats, call-off options, and highlighted selection ring.
- Fixed unauthenticated "Try Live Demo" button leading to a completely blank screen due to unhandled empty team responses from server/Firestore cold starts. Added resilient client-side and server-side fallback datasets in [`storage.ts`](server/src/db/storage.ts) and [`MatchdayContext.tsx`](client/src/context/MatchdayContext.tsx), along with helpful empty-state recovery cards in [`PitchView.tsx`](client/src/components/PitchView.tsx) and [`BenchView.tsx`](client/src/components/BenchView.tsx).
- Fixed private user team state persisting in memory after logging out and clicking the demo button. Implemented complete in-memory context purging, `localStorage` cache cleanup (`subshuffle_cached_*`), and URL query parameter sanitization upon sign-out and demo mode initialization.

---

## [1.0.0] - 2026-10-12

### Added
- **Equal Playing Time & Auto-Balance Rotation Engine**:
  - Fair match rotation algorithm (`rotationService.ts`) preventing consecutive benchings and distributing minutes evenly.
  - Configurable rotation intervals (5m, 8m, 10m, 12m, 15m, 20m).
  - Unused substitute prioritization and historical season minutes balancing.
  - Tactical substitution strategies: *Equal Game Time & Unused Subs*, *Positional Match (Like-for-like role preservation)*, and *Rolling Single Sub*.
  - Configurable match duration and period structures (2 Halves, 3 Periods, or 4 Quarters).
- **Interactive Pitch & Formation Support**:
  - Out-of-the-box support for **5-a-side**, **7-a-side**, **9-a-side**, and **11-a-side** youth football formats.
  - Custom formation builder with pitch coordinates editor (e.g., `2-3-1`, `3-2-1`, `2-4-1`, `3-1-2`).
  - Interactive visual pitch with one-click player swaps and positional drag-and-drop.
  - Interactive Bench View (`BenchView.tsx`) with player statuses, call-off controls, and suggested substitution indicators.
- **Roster & Player Tenure Management**:
  - Registration tenure tracking with optional sign-on and leave dates to restrict selection to active players.
  - Vacation and absence calendar (`PlayerHolidayModal.tsx`) with visual warning badges across all matchday rosters.
  - Bulk CSV player import modal (`CSVImportModal.tsx`) with validation.
  - Granular player roles: broad tactical categories (Goalkeeper, Defence, Midfield, Attack) and specific positional roles.
- **Fixtures & Multi-Fixture Matrix View**:
  - Comprehensive fixture scheduler and editor (`FixtureManager.tsx`, `EditFixtureModal.tsx`).
  - Panoramic season matrix table (`MatrixPage.tsx`, `RotationMatrix.tsx`) showing pitch lineups, bench, and rested players per fixture.
  - One-click clipboard export in formatted text and TSV for sharing via WhatsApp, email, or spreadsheets.
  - Printable team sheet layout (`PrintMatchSheet.tsx`).
- **Live Matchday & Post-Match Tracking**:
  - Live match console (`LiveMatchModal.tsx`) with in-game period timers and sideline suggested substitutions (`SuggestedSubsModal.tsx`).
  - Post-match participation tracking (`PostMatchModal.tsx`) supporting 100% equal credit default or minute-by-minute slider adjustments with coach notes.
  - Fair play analytics views: per-matchday breakdown (`MatchdayFairPlayView.tsx`) and aggregated season statistics (`SeasonFairPlayView.tsx`, `FairPlayStats.tsx`).
- **Administration & Multi-Team Support**:
  - Multi-team workspace switcher (`Navbar.tsx`) with independent squad rosters, pitch sizes, and formations per team.
  - Admin management portal (`AdminPortal.tsx`) featuring Club Settings (`AdminClubSettingsTab.tsx`), User Role Management (`AdminUsersTab.tsx`), and Data Backup/Export (`AdminBackupTab.tsx`).
  - Firebase Authentication with Google Sign-In and secure multi-tenant Firestore persistence with local mock fallback.
- **Internationalization (i18n)**:
  - Full localization support via `i18next` with language switcher (`LanguageSelector.tsx`) and translations for English (`en`), German (`de`), Spanish (`es`), and French (`fr`).
  - User preferences settings modal (`SettingsModal.tsx`).
- **Client Architecture & Offline PWA**:
  - Migration to TanStack Router (`router.tsx`) and TanStack Query (`queryClient.ts`) for modular page routing and caching.
  - Progressive Web App (PWA) offline support with service worker (`sw.js`) and web app manifest (`manifest.json`).
  - Skeleton loading states (`PageLoadingSkeleton.tsx`) and centralized modal manager (`GlobalModals.tsx`).
- **Automated Testing & CI/CD**:
  - Comprehensive Playwright end-to-end tests across Chromium, mobile, and tablet configurations.
  - Comprehensive Node.js test runner unit test suites for `rotationService` and storage modules.
  - GitHub Actions deployment workflow for Google Cloud Run (backend) and Firebase Hosting (frontend).

### Fixed
- Fixed deployment workflow script and README build instructions (`797bb0d`).
- Resolved reactive synchronization between pitch and bench selection during matchday call-offs.
