import assert from 'node:assert/strict';
import test from 'node:test';
import {cloudDashboardEnabled,isCloudDashboardPath} from './cloudDashboard.js';

test('the cloud host exposes only its dashboard and protected reads',()=>{
  assert.equal(cloudDashboardEnabled({}),false);
  assert.equal(cloudDashboardEnabled({SPACEEE_EXHIBITION_CLOUD_DASHBOARD:'1'}),true);
  for (const path of ['/admin-dashboard','/api/exhibition/admin','/api/exhibition/dashboard','/api/exhibition/dashboard/image',
    '/api/exhibition/health','/space-selection/studio.jpg','/images/space-bases/tea-room-furnished-v1.png']) {
    assert.equal(isCloudDashboardPath(path),true,path);
  }
  for (const path of ['/api/generate-space','/api/spaces/image','/api/generation-jobs/status','/control','/display',
    '/souvenir','/api/exhibition/session','/api/exhibition/socket','/api/exhibition/dashboard-heartbeat']) {
    assert.equal(isCloudDashboardPath(path),false,path);
  }
});
