import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const result = await build({ entryPoints: ['api/_lib/focusshieldHandoff.ts'], bundle: true, platform: 'node', format: 'esm', write: false });
const { createFocusShieldHandoff } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
const uid = '11111111-2222-4333-8444-555555555555', challenge = 'a'.repeat(48);
function mock({ authenticated = true, confirmed = true, generatedOwner = uid } = {}) {
  const calls = [];
  return { calls, admin: { auth: {
    getUser: async bearer => { calls.push(['getUser', bearer]); return { data: { user: authenticated ? { id: uid, email: 'owner@example.com', email_confirmed_at: confirmed ? '2026-01-01' : null } : null }, error: null }; },
    admin: { generateLink: async options => { calls.push(['generateLink', options]); return { data: { user: { id: generatedOwner }, properties: { hashed_token: 'b'.repeat(56) } }, error: null }; } },
  } } };
}
test('only a validated bearer can obtain an encrypted desktop handoff for its own account', async () => {
  const { admin, calls } = mock();
  const result = await createFocusShieldHandoff(admin, 'valid-bearer', challenge, 1000);
  assert.equal(result.status, 200);
  assert.deepEqual(calls[1], ['generateLink', { type: 'magiclink', email: 'owner@example.com' }]);
  const packed = Buffer.from(result.body.code.slice(4), 'base64url');
  const decipher = createDecipheriv('aes-192-gcm', Buffer.from(challenge, 'hex'), packed.subarray(0, 12));
  decipher.setAAD(Buffer.from('focusshield-browser-sign-in-v1')); decipher.setAuthTag(packed.subarray(12, 28));
  const payload = JSON.parse(Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]));
  assert.equal(payload.userId, uid); assert.equal(payload.tokenHash, 'b'.repeat(56)); assert.equal(payload.expiresAt, 601000);
  assert.equal(JSON.stringify(result.body).includes('owner@example.com'), false);
  assert.equal(JSON.stringify(result.body).includes('b'.repeat(56)), false);
});
test('missing/invalid bearer, invalid challenge, and unconfirmed email never mint an OTP', async () => {
  for (const [options, bearer, nonce, status] of [[{}, '', challenge, 401], [{ authenticated: false }, 'bad', challenge, 401], [{ confirmed: false }, 'valid', challenge, 403], [{}, 'valid', 'bad', 400]]) {
    const { admin, calls } = mock(options);
    assert.equal((await createFocusShieldHandoff(admin, bearer, nonce)).status, status);
    assert.equal(calls.some(call => call[0] === 'generateLink'), false);
  }
});
test('identity mismatch fails closed and independent attempts use fresh GCM nonces', async () => {
  const foreign = mock({ generatedOwner: 'different-user' });
  assert.equal((await createFocusShieldHandoff(foreign.admin, 'valid', challenge)).status, 503);
  const { admin } = mock();
  const a = await createFocusShieldHandoff(admin, 'valid', challenge), b = await createFocusShieldHandoff(admin, 'valid', challenge);
  assert.notEqual(a.body.code, b.body.code);
});
