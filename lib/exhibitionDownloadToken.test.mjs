import test from 'node:test';
import assert from 'node:assert/strict';
import {createExhibitionDownloadToken,readExhibitionDownloadToken} from './exhibitionDownloadToken.js';

test('mobile preview link is signed, bound to the session, and expires within five minutes',()=>{
  const previous=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY='fixture-secret-only-for-testing-123456789';
  try {
    const preview={generationId:'11111111-1111-4111-8111-111111111111',expiresAt:Date.now()+600000};
    const session={owner_id:'22222222-2222-4222-8222-222222222222',session_id:'33333333-3333-4333-8333-333333333333'};
    const token=createExhibitionDownloadToken(preview,session);
    const data=readExhibitionDownloadToken(token);
    assert.equal(data.generationId,preview.generationId);
    assert.equal(data.sessionId,session.session_id);
    assert.ok(data.expiresAt<=Date.now()+300000);
    assert.equal(readExhibitionDownloadToken(token+'x'),null);
    assert.equal(readExhibitionDownloadToken('invalid'),null);
    assert.throws(()=>createExhibitionDownloadToken({...preview,expiresAt:Date.now()-1},session));
  } finally {
    if (previous===undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY=previous;
  }
});

test('saved souvenir tokens also expire after five minutes',t=>{
  const previous=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY='fixture-secret-only-for-testing-123456789';
  t.after(()=>{if (previous===undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=previous;});
  const now=Date.now();
  const clock=t.mock.method(Date,'now',()=>now);
  const result={generationId:'11111111-1111-4111-8111-111111111111'};
  const session={owner_id:'22222222-2222-4222-8222-222222222222',session_id:'33333333-3333-4333-8333-333333333333'};
  const token=createExhibitionDownloadToken(result,session,{saved:true});
  assert.deepEqual(readExhibitionDownloadToken(token),{generationId:result.generationId,ownerId:session.owner_id,
    sessionId:session.session_id,source:'saved',expiresAt:now+300000});
  clock.mock.mockImplementation(()=>now+300000);
  assert.equal(readExhibitionDownloadToken(token),null);
});
