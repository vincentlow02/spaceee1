import assert from 'node:assert/strict';
import test from 'node:test';
import {interpolatePan} from './displayPan.js';

test('a reversal starts at the displayed pose and settles at the latest target without overshooting',()=>{
  const start={x:0,y:0,zoom:1};
  const first={x:1,y:-1,zoom:1.2};
  const visible=interpolatePan(start,first,.5);
  const reversed={x:-1,y:1,zoom:1};
  assert.deepEqual(visible,{x:.5,y:-.5,zoom:1.1});
  assert.deepEqual(interpolatePan(visible,reversed,-1),visible);
  assert.deepEqual(interpolatePan(visible,reversed,.5),{x:-.25,y:.25,zoom:1.05});
  assert.equal(interpolatePan(visible,reversed,3),reversed);
});
