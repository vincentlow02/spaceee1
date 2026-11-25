import test from 'node:test';
import assert from 'node:assert/strict';
import {clampPan,panBounds} from './panBounds.js';
test('pan limits follow the measured container and zoom, including zero-sized axes',()=>{
  const base=panBounds(1000,600,1),zoom=panBounds(1000,600,1.2);
  assert.ok(Math.abs(base.x-60)<1e-9);assert.ok(Math.abs(base.y-36)<1e-9);
  assert.ok(zoom.x>base.x && zoom.y>base.y);
  assert.equal(panBounds(0,600,1).x,0);
  assert.equal(panBounds(NaN,0,NaN).x,0);
  assert.equal(clampPan(10000,base.y),base.y);
  assert.equal(clampPan(-10000,base.y),-base.y);
  assert.equal(clampPan(1,0),0);
});
test('clamping every animated frame prevents exposure during zoom out and resize',()=>{
  for(const scale of [1.2,1.15,1.1,1.05,1]) for(const [width,height] of [[1024,768],[768,1024],[640,400]]) {
    const bounds=panBounds(width,height,scale);
    for(const requested of [-10000,-500,0,500,10000]) {
      const x=clampPan(requested,bounds.x),y=clampPan(requested,bounds.y);
      assert.ok(Math.abs(x)<=bounds.x && Math.abs(y)<=bounds.y);
    }
  }
});
