import test from 'node:test';
import assert from 'node:assert/strict';
import {digestSecret,isOwner,isSameOrigin,newPairingSecret} from './sessionSecurity.js';

test('Next dev compares the actual loopback origin while production stays strict',t=>{
  const previous=process.env.NODE_ENV;
  t.after(()=>{
    if (previous===undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV=previous;
  });
  const from=(origin,host='127.0.0.1:3873')=>new Request('http://localhost:3873/api/exhibition/admin',{headers:{origin,host}});
  process.env.NODE_ENV='development';
  assert.equal(isSameOrigin(from('http://127.0.0.1:3873')),true);
  assert.equal(isSameOrigin(from('http://localhost:3873')),false);
  assert.equal(isSameOrigin(from('http://127.0.0.1:3874')),false);
  assert.equal(isSameOrigin(from('http://127.0.0.1:3873','unrelated.example')),false);
  process.env.NODE_ENV='production';
  assert.equal(isSameOrigin(from('http://127.0.0.1:3873')),false);
});

test('owner check rejects guests and unconfigured accounts',()=>{
  assert.equal(isOwner({id:'owner',is_anonymous:false},'owner'),true);
  assert.equal(isOwner({id:'owner',is_anonymous:true},'owner'),false);
  assert.equal(isOwner({id:'owner'},'owner'),false);
  assert.equal(isOwner({id:'owner'},''),false);
  assert.equal(isOwner({id:'other'},'owner'),false);
});

test('a pinned HTTPS origin works through a proxy and rejects other hosts or invalid configuration',t=>{
  const previous=process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN;
  t.after(()=>{
    if (previous===undefined) delete process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN;
    else process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN=previous;
  });
  const origin='https://exhibition.example';
  const request=(headers={})=>new Request('http://127.0.0.1:3000/api/exhibition/admin',{
    headers:{origin,host:'exhibition.example',...headers},
  });
  process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN=origin;
  assert.equal(isSameOrigin(request()),true);
  assert.equal(isSameOrigin(request({origin:'https://other.example','x-forwarded-host':'exhibition.example'})),false);
  assert.equal(isSameOrigin(request({host:'other.example','x-forwarded-host':'exhibition.example'})),false);
  assert.equal(isSameOrigin(request({origin:'http://exhibition.example'})),false);
  assert.equal(isSameOrigin(request({origin:'null'})),false);
  process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN=origin+'/';
  assert.equal(isSameOrigin(request()),true);
  for (const invalid of ['',origin+'/admin',origin+'?mode=preview','http://exhibition.example','https://user@exhibition.example']) {
    process.env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN=invalid;
    assert.equal(isSameOrigin(request()),false,invalid);
  }
});
test('pairing credentials have high entropy, strict encoding, and same-origin mutations',()=>{
  const secret=newPairingSecret();
  assert.notEqual(secret,newPairingSecret());
  assert.match(digestSecret(secret),/^[a-f0-9]{64}$/);
  assert.equal(digestSecret('short'),null);
  assert.equal(isSameOrigin(new Request('https://example.org/control',{headers:{origin:'https://example.org'}})),true);
  assert.equal(isSameOrigin(new Request('https://example.org/control',{headers:{origin:'https://attacker.example'}})),false);
});
