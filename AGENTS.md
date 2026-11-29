# Repository Rules & Guidelines for Agents and Contributors

## Changelog Policy (Mandatory)

This repository strictly maintains a `CHANGELOG.md` following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) standards and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

### When to Update `CHANGELOG.md`
Every time you:
1. **Add a new feature** or component (`### Added`)
2. **Modify or enhance an existing feature/behavior** (`### Changed`)
3. **Deprecate an API, component, or behavior** (`### Deprecated`)
4. **Remove a feature or file** (`### Removed`)
5. **Fix a bug or error** (`### Fixed`)
6. **Address a security concern or vulnerability** (`### Security`)

**You MUST record the change in `CHANGELOG.md` under the `## [Unreleased]` section.**

### Formatting Guidelines
- Add the entry as a bullet point under the appropriate subheader (`Added`, `Changed`, `Fixed`, etc.) within `## [Unreleased]`.
- Provide a concise description of what was changed and why, linking to relevant components or modules (e.g. `BenchView.tsx`, `rotationService.ts`) where appropriate.
- Never let code changes (features, enhancements, bug fixes) be finalized without an accompanying `CHANGELOG.md` update.

## Continuous Documentation & User Guide Policy (Mandatory)

Whenever you add a feature, update workflows, change settings, or modify UI interactions:
- **You MUST update [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md)** to reflect the changes in a clear, coach-friendly tone for grassroots volunteers.
- Run `npm run lint:docs` to verify internal anchor links and ensure all required core topic sections remain intact.

## Configured Project Subagents (`.agents/agents/`)

Delegate domain-specific tasks to the specialized subagents configured in [`.agents/agents/`](.agents/agents/):
- **`fullstack-specialist`** ([`fullstack-specialist.md`](.agents/agents/fullstack-specialist.md)): React 19 web client (`client/`, `admin/`), Express/Firestore & in-memory mock backend (`server/`), and shared rotation algorithms (`packages/shared/`).
- **`mobile-specialist`** ([`mobile-specialist.md`](.agents/agents/mobile-specialist.md)): Expo / React Native mobile application (`mobile/`), native Google Sign-In, and touchline Live Match workflows.
- **`qa-test-specialist`** ([`qa-test-specialist.md`](.agents/agents/qa-test-specialist.md)): Server unit/integration tests (`npm test`), Playwright E2E suites across desktop/mobile/tablet (`npm run test:e2e`), and build/type verification.
- **`release-docs-compliance-specialist`** ([`release-docs-compliance-specialist.md`](.agents/agents/release-docs-compliance-specialist.md)): Dual-changelog sync (`CHANGELOG.md` & `CHANGELOG.user.md`), `docs/USER_GUIDE.md` updates (`npm run lint:docs`), GDPR/Google Play compliance, and `beta` staging branch gatekeeping.
- **`devops-integrations-specialist`** ([`devops-integrations-specialist.md`](.agents/agents/devops-integrations-specialist.md)): Cloud Run zero-idle-cost hosting, Firebase multi-site rewrites (`live` & `beta`), `firestore.rules`, Stripe Billing webhooks, Jira Service Management support desk, and GitHub Actions CI/CD.
- **`security-pentest-specialist`** ([`security-pentest-specialist.md`](.agents/agents/security-pentest-specialist.md)): Authorized local security audits, OWASP/IDOR/RBAC verification, Firestore rules inspection, webhook integrity checks, dependency/secret scanning, and defensive security regression tests (`server/src/tests/`).


