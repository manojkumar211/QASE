# DOM Intelligence module

The module is additive. It is not yet wired into production routes. Inject configured Playwright browser types and QASE's existing evidence-store implementation.

Example:
```js
import { chromium, firefox } from 'playwright';
import { PlaywrightDomAdapter, UniversalDomIntelligenceEngine } from './index.js';
const engine = new UniversalDomIntelligenceEngine({
  adapters: {
    chrome: new PlaywrightDomAdapter({ browserName: 'chrome', playwright: { chromium } }),
    edge: new PlaywrightDomAdapter({ browserName: 'edge', playwright: { chromium } }),
    firefox: new PlaywrightDomAdapter({ browserName: 'firefox', playwright: { firefox } })
  },
  evidenceStore: existingQaseEvidenceStore
});
```
Configure Safari only with an authorized W3C WebDriver transport to native macOS safaridriver.
