# Roadmap

- [x] Create owner-scoped atomic backup restore; isolated PostgreSQL rollback/dependency/ownership tests pass. No real user records modified; live destructive restore remains untested.
- [x] Fix six-item bottom navigation spacing; authenticated browser checks and screenshots confirm distinct labels at 280, 320, 360, 384 and 414 pixels.

- [x] Disable Android input capture without altering numeric validation; 8 Hindi/composition regression tests and 99 total tests pass; automatic TypeScript/preview validation succeeds; release APK/AAB tasks attempted after providing JDK 21.
- [x] Inspect current branch and preserve prior changes; run official Capacitor sync/update and actual Gradle debug build; install and confirm JDK 21, Android platform 36, build-tools 36.0.0 and platform-tools; rerun all 8 Hindi/composition tests successfully.
- [ ] Complete genuine production assets and Android APK/AAB — blocked by missing local dist and the platform prohibition on manually running website builds; automatic preview build is successful but does not supply local dist. Official update cannot finish Cordova generation without web assets. Debug failed on missing cordova.variables.gradle; release APK/AAB not run because debug failed. Release signing file is absent.
- [ ] Confirm Hindi Gboard and voice typing on a physical Android device — blocked by no connected Android device.

- [x] Audit and secure Play purchase account ownership without database changes; test verification, restore and acknowledgement; inspect only Play secret names and report release blockers without deploying.
- [ ] Release the account-binding billing fix — blocked by missing Play secrets, unverified external permissions, explicit deployment approval, native Android build and real two-account Play purchase/restore tests; unbound legacy purchases require safe manual review.

- [x] Remove whole-rupee rounding from the two audited UPI entry paths, match displayed balances, and run exact-paise regression tests (37 targeted / 62 total pass; automatic preview build OK).
- [ ] Verify the fractional-balance UPI flow with real account records on a phone — blocked by no ledger records in the requesting account and no connected UPI device; mocked component flows passed.

- [x] Correct Google initialization and reconcile configuration with the existing Android application ID.
- [x] Unify verified Play Billing purchase processing, acknowledgement, manual restore and launch/resume recovery.
- [x] Use one exact paise-based amount for UPI QR and payment intents.
- [x] Validate targeted tests, preview and Android configuration; report device/Play Console verification blockers.
- [ ] Confirm actual Play Console package, app-signing SHA-1 and active product/base plans — blocked by unavailable Play Console/Google configuration access.
- [ ] Configure and verify required Play purchase-verification credentials — required secret names were not present in the accessible list.
- [ ] Compile/sync and test latest APK on Android/Play — blocked by missing local production web assets, incomplete official Capacitor sync, absent release signing and no connected device; JDK 21 and required SDK packages are now installed in this sandbox.

- [x] Replace native browser Google OAuth with the Android account picker and ID-token sign-in.
- [x] Request camera and location permissions when attendance, face scan, and GPS features are opened.
- [x] Confirm Android camera and fine/coarse location declarations.
- [x] Set Android versionCode 9 and versionName 1.0.8.
- [x] Build and sync Android assets/plugins.
- [x] Replace the native Google Sign-In placeholder with the configured web client ID.
- [x] Add clear Hindi email-confirmation guidance and a throttled resend action.
- [x] Add OTP resend with a 30-second cooldown and clear status messages.
- [x] Add database-backed Material Entry / Stock Management with summaries and filters.
- [x] Add Material Entry access from Dashboard navigation.
- [x] Verify Material Entry save, readback, filters, and responsive layout.
- [x] Standardize editable fields on the full multilingual text keyboard while preserving secure and picker controls.

## Fix all identified issues — Pro Yearly untouched
- [x] Attendance-only saves preserve advances; advance-only writes do not create Present/full-day wages. No old records changed.
- [x] Per-owner offline queue, merged field patches, revision-safe removal, retry and owner/worker validation; tested.
- [x] Full historical ledger, >1000 pagination, read failures as errors, overnight hours; financial rules unchanged.
- [x] Site attendance counts, report error states, exact salary/UPI prefill and confirmation; real signed-in report checked read-only.
- [x] Native deep links reject supplied sessions; logout/account switches clear Premium/trial hints and remount screens; no default Admin/staff elevation in app.
- [x] New pending/rejected punches cannot award wages; tagged rows recomputed from approved logs; photo capture no longer labelled face matching.
- [x] Backup pagination, owner-scoped pending files/success timestamp, photo-reference disclosure; existing atomic restore/migration confirmed; preflight blocks snapshots missing current IDs.
- [x] Basic's confirmed 50-worker rule guarded in app; integer-backed amounts reject decimals instead of silently truncating; Error Boundary added.
- [x] Web Google uses existing managed helper and same-origin public return; provider already enabled, no credentials changed; native sign-in code untouched.
- [ ] Complete/verify real website Google sign-in — no provider completion in browser check; custom OAuth callback/Console configuration not verified, and credentials cannot be changed in this request.
- [ ] Atomic GPS review + safe handling of legacy/manual punched rows — needs database transaction/provenance support; user explicitly declined Database changes.
- [ ] Server-enforced Basic worker cap, decimal storage, verified worker linking and protection against self-claimed roles — requires Database changes; user explicitly declined them. App linking is disabled, not server RPC removal.
- [ ] Server merge-only restore protecting concurrent records — existing replace-style transaction retained; client preflight reduces accidental loss but is not an atomic concurrency guarantee. User declined Database changes.
- [ ] Native/Play/UPI device and production restore verification — no phone/test track available; no real operational writes permitted/performed.
