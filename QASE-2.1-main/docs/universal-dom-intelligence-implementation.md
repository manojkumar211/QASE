# QASE Universal DOM Intelligence – implementation patch

## Added foundation
- Shared `UniversalDomIntelligenceEngine` with normalized execution statuses.
- Playwright adapter for Chrome/Edge Chromium and Firefox/Gecko.
- Native Safari adapter contract requiring a W3C WebDriver transport connected to macOS safaridriver. Playwright WebKit is never labelled native Safari.
- DOM metadata, visibility, geometry and selected CSS extraction.
- Sensitive form values are not collected; sensitive attribute names are excluded.
- Initial horizontal overflow, missing image alt and detectable missing control-name checks.
- Before/after DOM snapshot comparison.
- Actual screenshot capture with an injectable QASE evidence-store hook.
- Honest Blocked/Inconclusive results when an adapter or real browser session is unavailable.

## Required application integration
Before exposing this engine through QASE UI/routes, integrate it with existing authentication, tenant/project authorization, target URL/SSRF policy, run queue, cancellation, persistence, audit logging and evidence-bundle services. URL parsing alone is not SSRF protection. Do not expose a public unauthenticated route around this module.

## Browser execution truth
Chrome and Edge require their branded channels installed to claim branded execution. Firefox uses Playwright Firefox. Native Safari requires macOS safaridriver via the injected W3C transport. WebKit is not equivalent to native Safari.

## Validation
Run `node --test server/domIntelligence/index.test.js`, followed by the full `npm test` regression suite and real-browser acceptance tests.

## Scope limitation
This is an additive foundation, not completion of every phase in the master prompt. API/backend/database suites, active security testing, full WCAG conformance, animation and performance suites, AI test generation, root-cause analysis, visual screenshot comparison, multi-browser orchestration, dashboard wiring, durable run/report lifecycle and native Safari host provisioning remain follow-on work.
