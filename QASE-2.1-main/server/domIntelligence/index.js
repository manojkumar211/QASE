import { randomUUID } from 'node:crypto';

export const EXECUTION_STATUS = Object.freeze({
  NOT_STARTED: 'Not Started', IN_PROGRESS: 'In Progress', PASSED: 'Passed',
  FAILED: 'Failed', BLOCKED: 'Blocked', SKIPPED: 'Skipped',
  INCONCLUSIVE: 'Inconclusive', REVALIDATION: 'Requires Revalidation'
});
const BROWSERS = new Set(['chrome', 'edge', 'firefox', 'safari']);

export class DomEngineError extends Error {
  constructor(message, code, details = {}) {
    super(message); this.name = 'DomEngineError'; this.code = code; this.details = details;
  }
}
export function normalizeTargetUrl(value) {
  let url;
  try { url = new URL(String(value)); }
  catch { throw new DomEngineError('A valid absolute target URL is required.', 'INVALID_URL'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new DomEngineError('Only HTTP(S) URLs are supported.', 'UNSUPPORTED_PROTOCOL');
  if (url.username || url.password) throw new DomEngineError('Credentials in target URLs are rejected.', 'URL_CREDENTIALS_REJECTED');
  return url.toString();
}
export function redactSensitiveValue(value) {
  return String(value ?? '').replace(/(authorization|cookie|set-cookie|password|passwd|token|secret|api[_-]?key)\\s*[:=]\\s*[^,\\s;]+/ig, '$1=[REDACTED]').slice(0, 1000);
}

export class PlaywrightDomAdapter {
  constructor({ browserName, playwright, launchOptions = {}, contextOptions = {} } = {}) {
    if (!['chrome', 'edge', 'firefox'].includes(browserName)) throw new DomEngineError('Playwright adapter supports Chrome, Edge and Firefox only.', 'INVALID_ADAPTER');
    if (!playwright) throw new DomEngineError('Playwright browser types are required.', 'PLAYWRIGHT_REQUIRED');
    Object.assign(this, { browserName, playwright, launchOptions, contextOptions });
    this.browser = this.context = this.page = null;
  }
  async connect({ url, timeoutMs = 30000 } = {}) {
    const target = normalizeTargetUrl(url);
    const type = this.browserName === 'firefox' ? this.playwright.firefox : this.playwright.chromium;
    const options = { ...this.launchOptions, timeout: timeoutMs };
    if (this.browserName === 'edge' && !options.channel) options.channel = 'msedge';
    if (this.browserName === 'chrome' && !options.channel) options.channel = 'chrome';
    try {
      this.browser = await type.launch(options);
      this.context = await this.browser.newContext(this.contextOptions);
      this.page = await this.context.newPage();
      await this.page.goto(target, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      return { browser: this.browserName, version: this.browser.version(), url: this.page.url(), connected: true, executionType: 'real-browser' };
    } catch (error) {
      await this.close();
      throw new DomEngineError(`Could not establish real ${this.browserName} session: ${error.message}`, 'BROWSER_CONNECT_FAILED');
    }
  }
  async inspect() {
    this.assertConnected();
    return this.page.evaluate(() => {
      const secret = /password|token|secret|authorization|cookie|api.?key/i;
      const elements = [...document.querySelectorAll('html *')].map((el, index) => {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el), attributes = {};
        for (const a of [...el.attributes]) if (!secret.test(a.name)) attributes[a.name] = a.value.slice(0, 300);
        const form = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
        return { index, tag: el.tagName.toLowerCase(), id: el.id || null,
          className: typeof el.className === 'string' ? el.className : '',
          attributes, text: form ? '' : (el.innerText || '').trim().slice(0, 500),
          accessibleName: el.getAttribute('aria-label') || el.getAttribute('alt') || el.innerText?.trim()?.slice(0, 160) || null,
          visible: s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0,
          enabled: !('disabled' in el) || !el.disabled,
          rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
          css: { display: s.display, position: s.position, overflow: s.overflow, zIndex: s.zIndex } };
      });
      return { url: location.href, title: document.title, capturedAt: new Date().toISOString(),
        viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
        document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
        elementCount: elements.length, elements };
    });
  }
  async screenshot() { this.assertConnected(); return this.page.screenshot({ fullPage: true, type: 'png' }); }
  async close() {
    await this.context?.close().catch(() => {}); await this.browser?.close().catch(() => {});
    this.browser = this.context = this.page = null;
  }
  assertConnected() { if (!this.page || !this.browser || this.page.isClosed()) throw new DomEngineError('Browser session is not connected.', 'SESSION_NOT_CONNECTED'); }
}

/** Native Safari requires an injected W3C WebDriver transport to macOS safaridriver. */
export class NativeSafariAdapter {
  constructor({ webdriver } = {}) {
    if (!webdriver || typeof webdriver.createSession !== 'function') throw new DomEngineError('Native Safari requires a W3C WebDriver transport connected to macOS safaridriver.', 'SAFARI_DRIVER_REQUIRED');
    this.webdriver = webdriver; this.session = null;
  }
  async connect({ url } = {}) {
    const target = normalizeTargetUrl(url);
    this.session = await this.webdriver.createSession({ browserName: 'safari' });
    try { await this.webdriver.navigate(this.session, target); return { browser: 'safari', engine: 'webkit', executionType: 'native-safari', connected: true, url: target }; }
    catch (e) { await this.close(); throw new DomEngineError(`Native Safari session failed: ${e.message}`, 'SAFARI_CONNECT_FAILED'); }
  }
  async inspect() {
    if (!this.session) throw new DomEngineError('Safari is not connected.', 'SESSION_NOT_CONNECTED');
    return this.webdriver.execute(this.session, `return (() => { const nodes=[...document.querySelectorAll('html *')]; return {url:location.href,title:document.title,capturedAt:new Date().toISOString(),viewport:{width:innerWidth,height:innerHeight,devicePixelRatio},document:{width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight},elementCount:nodes.length,elements:nodes.map((e,index)=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e),form=/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName);return {index,tag:e.tagName.toLowerCase(),id:e.id||null,text:form?'':(e.innerText||'').trim().slice(0,500),visible:s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0,enabled:!('disabled'in e)||!e.disabled,rect:{x:r.x,y:r.y,width:r.width,height:r.height},css:{display:s.display,position:s.position,overflow:s.overflow,zIndex:s.zIndex}}})}})()`);
  }
  async screenshot() { if (!this.session) throw new DomEngineError('Safari is not connected.', 'SESSION_NOT_CONNECTED'); return this.webdriver.screenshot(this.session); }
  async close() { if (this.session) await this.webdriver.deleteSession(this.session).catch(() => {}); this.session = null; }
}

export function analyzeLayout(snapshot) {
  const findings = [];
  for (const e of snapshot?.elements ?? []) {
    if (!e.visible) continue;
    if (e.tag === 'img' && !e.attributes?.alt?.trim()) findings.push({ rule: 'IMAGE_MISSING_ALT', severity: 'moderate', elementIndex: e.index });
    if (/^(button|a|input|select|textarea)$/.test(e.tag) && !e.accessibleName && !e.attributes?.['aria-labelledby']) findings.push({ rule: 'INTERACTIVE_CONTROL_NO_NAME', severity: 'moderate', elementIndex: e.index });
    if (e.rect?.width > snapshot.viewport.width + 2) findings.push({ rule: 'ELEMENT_EXCEEDS_VIEWPORT', severity: 'medium', elementIndex: e.index });
  }
  if (snapshot?.document?.width > snapshot?.viewport?.width + 2) findings.push({ rule: 'HORIZONTAL_DOCUMENT_OVERFLOW', severity: 'medium' });
  return findings;
}
export function compareDomSnapshots(before, after) {
  const key = e => `${e.tag}|${e.id || ''}|${e.attributes?.['data-testid'] || ''}|${e.className || ''}`;
  const a = new Map((before?.elements || []).map(e => [key(e), e])), b = new Map((after?.elements || []).map(e => [key(e), e]));
  const added = [], removed = [], changed = [];
  for (const [k, e] of b) { if (!a.has(k)) added.push(e); else if (JSON.stringify(a.get(k)) !== JSON.stringify(e)) changed.push({ before: a.get(k), after: e }); }
  for (const [k, e] of a) if (!b.has(k)) removed.push(e);
  return { added, removed, changed };
}

export class UniversalDomIntelligenceEngine {
  constructor({ adapters = {}, evidenceStore = null, logger = null } = {}) { Object.assign(this, { adapters, evidenceStore, logger }); }
  async run({ browser, url, captureScreenshot = true, timeoutMs = 30000 } = {}) {
    const result = { id: randomUUID(), browser, url, status: EXECUTION_STATUS.IN_PROGRESS,
      startedAt: new Date().toISOString(), findings: [], evidence: [], limitations: [] };
    if (!BROWSERS.has(browser) || !this.adapters[browser]) return { ...result, status: EXECUTION_STATUS.BLOCKED, limitations: ['No supported adapter is configured for this browser.'] };
    const adapter = this.adapters[browser]; let timer;
    try {
      await Promise.race([adapter.connect({ url, timeoutMs }), new Promise((_, reject) => { timer = setTimeout(() => reject(new DomEngineError('Browser connection timed out.', 'TIMEOUT')), timeoutMs); })]);
      clearTimeout(timer);
      result.snapshot = await adapter.inspect();
      result.findings = analyzeLayout(result.snapshot);
      if (captureScreenshot) {
        const bytes = await adapter.screenshot();
        if (!(Buffer.isBuffer(bytes) || bytes instanceof Uint8Array)) result.limitations.push('Screenshot bytes were not returned; evidence not recorded.');
        else if (this.evidenceStore?.save) result.evidence.push({ type: 'screenshot', ...(await this.evidenceStore.save({ id: result.id, browser, mimeType: 'image/png', bytes })) });
        else { result.screenshotBytes = bytes; result.limitations.push('Screenshot captured in memory only; connect QASE evidence persistence.'); }
      }
      result.status = result.findings.length ? EXECUTION_STATUS.FAILED : EXECUTION_STATUS.PASSED;
    } catch (error) {
      clearTimeout(timer); result.status = error?.code === 'TIMEOUT' ? EXECUTION_STATUS.BLOCKED : EXECUTION_STATUS.INCONCLUSIVE;
      result.errorCode = error?.code || 'UNEXPECTED_ERROR'; result.limitations.push(redactSensitiveValue(error?.message));
      this.logger?.error?.('qase.dom.run.failed', { runId: result.id, browser, code: result.errorCode });
    } finally {
      await adapter.close?.().catch(() => {}); result.finishedAt = new Date().toISOString();
    }
    return result;
  }
}
