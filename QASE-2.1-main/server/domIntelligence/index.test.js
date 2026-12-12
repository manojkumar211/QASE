import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTargetUrl, analyzeLayout, compareDomSnapshots, UniversalDomIntelligenceEngine, NativeSafariAdapter } from './index.js';

test('target URL validation rejects unsafe schemes and embedded credentials', () => {
  assert.equal(normalizeTargetUrl('https://example.com'), 'https://example.com/');
  assert.throws(() => normalizeTargetUrl('file:///etc/passwd'));
  assert.throws(() => normalizeTargetUrl('https://user:pass@example.com'));
});
test('layout checks detect overflow and missing accessible names', () => {
  const f = analyzeLayout({ viewport: { width: 800, height: 600 }, document: { width: 900, height: 600 },
    elements: [{ index: 1, tag: 'button', visible: true, accessibleName: null, attributes: {}, rect: { width: 20 } },
      { index: 2, tag: 'img', visible: true, attributes: {}, rect: { width: 20 } }] });
  assert.ok(f.some(x => x.rule === 'HORIZONTAL_DOCUMENT_OVERFLOW'));
  assert.ok(f.some(x => x.rule === 'INTERACTIVE_CONTROL_NO_NAME'));
  assert.ok(f.some(x => x.rule === 'IMAGE_MISSING_ALT'));
});
test('snapshot diff identifies added, removed and changed nodes', () => {
  const d = compareDomSnapshots({ elements: [{ tag: 'p', id: 'a', text: 'old' }, { tag: 'span', id: 'gone' }] },
    { elements: [{ tag: 'p', id: 'a', text: 'new' }, { tag: 'button', id: 'new' }] });
  assert.equal(d.added.length, 1); assert.equal(d.removed.length, 1); assert.equal(d.changed.length, 1);
});
test('missing adapter is Blocked rather than Passed', async () => {
  const result = await new UniversalDomIntelligenceEngine().run({ browser: 'safari', url: 'https://example.com' });
  assert.equal(result.status, 'Blocked');
});
test('Safari adapter requires native WebDriver transport', () => {
  assert.throws(() => new NativeSafariAdapter(), /W3C WebDriver transport/);
});
