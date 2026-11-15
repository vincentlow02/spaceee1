import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticateWithPassword } from './emailPasswordAuth.js';

test('sign in returns the real session and propagates credential errors', async () => {
  const session = { user: { id: '64b8330d-42bb-4f41-ab39-29e833394600' } };
  const auth = { signInWithPassword: async input => {
    assert.deepEqual(input, { email: 'test@example.com', password: 'secret' });
    return { data: { session }, error: null };
  } };
  assert.equal((await authenticateWithPassword(auth, { email:'test@example.com', password:'secret' })).data.session, session);
  const error = { code:'invalid_credentials' };
  auth.signInWithPassword = async () => ({ data:{session:null}, error });
  assert.equal((await authenticateWithPassword(auth, { email:'test@example.com', password:'wrong' })).error, error);
});

test('signup passes the confirmation redirect and preserves a pending session', async () => {
  const auth = { signUp: async input => {
    assert.equal(input.options.emailRedirectTo, 'https://example.com/auth/callback');
    return { data:{session:null}, error:null };
  } };
  assert.equal((await authenticateWithPassword(auth, { email:'test@example.com', password:'password', signup:true, redirectTo:'https://example.com/auth/callback' })).data.session, null);
});
