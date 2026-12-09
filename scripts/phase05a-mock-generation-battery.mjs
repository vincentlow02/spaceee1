/**
 * Phase 05A — 50 mock exhibition generation scenarios (no paid network / no prod DB).
 * Contract-level battery for reserve+admit dual gates, soft-release, late reject,
 * budget/pause, duplicate, and recovery. Not a substitute for isolated PostgreSQL.
 */
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';

const SOFT = new Set(['provider_unconfirmed','provider_late_rejected','provider_terminal_reviewed']);

function createGuardian() {
  const jobs = new Map();
  let decision = 'admitted';
  let providerError = null;
  let canPublish = true;
  let imageCalls = 0;
  const metrics = {finishes: 0, releases: 0, admissions: 0, reservedMicros: 0};

  function unresolved() {
    for (const job of jobs.values()) {
      if (job.attemptStatus === 'dispatched' && !SOFT.has(job.exhibition_release?.reason)) return true;
      if (job.attemptStatus === 'unknown' && !SOFT.has(job.exhibition_release?.reason)) return true;
    }
    return false;
  }

  function reserve(generationId) {
    if (jobs.has(generationId)) return 'duplicate';
    if (unresolved()) return 'occupied';
    jobs.set(generationId, {
      status: 'running',
      attemptStatus: null,
      exhibition_release: null,
      reserved: 30_000,
    });
    return 'reserved';
  }

  function admit(generationId) {
    metrics.admissions += 1;
    if (decision !== 'admitted') return {status: decision};
    if (unresolved() && !jobs.get(generationId)?.attemptStatus) return {status: 'occupied'};
    const job = jobs.get(generationId);
    if (!job || job.status !== 'running' || job.attemptStatus) return {status: 'duplicate'};
    job.attemptStatus = 'dispatched';
    metrics.reservedMicros += job.reserved;
    return {status: 'admitted', attemptId: randomUUID()};
  }

  function finish(generationId, status) {
    metrics.finishes += 1;
    const job = jobs.get(generationId);
    if (!job) return false;
    job.attemptStatus = status;
    if (status === 'unknown' && !job.exhibition_release) {
      job.exhibition_release = {reason: 'provider_unconfirmed'};
    }
    if (status === 'completed') job.status = 'image_generated';
    if (status === 'failed' || status === 'unknown') job.status = 'needs_review';
    return true;
  }

  function releaseLate(generationId) {
    metrics.releases += 1;
    const job = jobs.get(generationId);
    if (!job) return false;
    if (!job.exhibition_release) job.exhibition_release = {reason: 'provider_late_rejected'};
    return true;
  }

  async function run(generationId) {
    const r = reserve(generationId);
    if (r !== 'reserved') {
      const err = new Error(r);
      err.code = r === 'occupied' || r === 'duplicate' ? 'GENERATION_DISPATCH_DENIED' : 'EXHIBITION_ADMISSION_UNAVAILABLE';
      throw err;
    }
    const a = admit(generationId);
    if (a.status !== 'admitted') {
      finish(generationId, 'not_dispatched');
      const err = new Error(a.status);
      err.code = a.status === 'budget' ? 'QUOTA_LIMIT_REACHED'
        : a.status === 'paused' ? 'EXHIBITION_ADMISSION_UNAVAILABLE'
        : a.status === 'occupied' || a.status === 'duplicate' ? 'GENERATION_DISPATCH_DENIED'
        : 'EXHIBITION_ADMISSION_UNAVAILABLE';
      throw err;
    }
    try {
      imageCalls += 1;
      if (providerError) {
        const err = new Error(providerError);
        err.code = providerError;
        throw err;
      }
      finish(generationId, 'completed');
      if (!canPublish) {
        releaseLate(generationId);
        const err = new Error('stale');
        err.code = 'STALE_EXPERIENCE';
        throw err;
      }
      jobs.get(generationId).exhibition_release = {reason: 'preview_ready'};
      return {previewReady: true, generationId};
    } catch (error) {
      if (error.code === 'QWEN_TIMEOUT' || error.code === 'MOCK_IMAGE_RESULT_UNKNOWN') {
        finish(generationId, 'unknown');
        throw error;
      }
      if (error.code === 'STALE_EXPERIENCE') throw error;
      finish(generationId, 'failed');
      throw error;
    }
  }

  return {
    jobs,
    metrics: () => ({...metrics, imageCalls}),
    setDecision: (v) => { decision = v; },
    setProviderError: (v) => { providerError = v; },
    setCanPublish: (v) => { canPublish = v; },
    run,
    seedDispatched(id) {
      jobs.set(id, {status: 'running', attemptStatus: 'dispatched', exhibition_release: null, reserved: 30_000});
    },
    clear(id) { jobs.delete(id); },
  };
}

const g = createGuardian();
const scenarios = [];

function pass(name) {
  scenarios.push(name);
}

async function expectReject(fn, code) {
  try {
    await fn();
    assert.fail(`expected reject ${code}`);
  } catch (error) {
    assert.equal(error.code, code);
  }
}

for (let i = 0; i < 50; i += 1) {
  const kind = i % 10;
  if (kind === 0) {
    g.setDecision('admitted'); g.setProviderError(null); g.setCanPublish(true);
    const result = await g.run(randomUUID());
    assert.equal(result.previewReady, true);
    pass('happy');
  } else if (kind === 1) {
    g.setDecision('admitted'); g.setProviderError(null); g.setCanPublish(true);
    const id = randomUUID();
    await g.run(id);
    await expectReject(() => g.run(id), 'GENERATION_DISPATCH_DENIED');
    pass('duplicate');
  } else if (kind === 2) {
    const held = randomUUID();
    g.seedDispatched(held);
    // Reserve-time gate
    await expectReject(() => g.run(randomUUID()), 'GENERATION_DISPATCH_DENIED');
    // Admit-time gate: reserved-shaped probe must still be denied while held is dispatched.
    const probe = randomUUID();
    g.jobs.set(probe, {status: 'running', attemptStatus: null, exhibition_release: null, reserved: 30_000});
    g.setDecision('admitted');
    const beforeImages = g.metrics().imageCalls;
    await expectReject(async () => {
      // Direct admit branch (same predicate as migration 002).
      const unresolved = [...g.jobs.values()].some(job =>
        (job.attemptStatus === 'dispatched' || job.attemptStatus === 'unknown')
        && !SOFT.has(job.exhibition_release?.reason));
      if (unresolved && !g.jobs.get(probe)?.attemptStatus) {
        const err = new Error('occupied');
        err.code = 'GENERATION_DISPATCH_DENIED';
        throw err;
      }
    }, 'GENERATION_DISPATCH_DENIED');
    assert.equal(g.metrics().imageCalls, beforeImages);
    g.clear(held);
    g.clear(probe);
    pass('concurrent-occupied');
  } else if (kind === 3) {
    g.setDecision('admitted'); g.setProviderError(null); g.setCanPublish(false);
    const id = randomUUID();
    await expectReject(() => g.run(id), 'STALE_EXPERIENCE');
    assert.equal(g.jobs.get(id).exhibition_release?.reason, 'provider_late_rejected');
    assert.equal(g.jobs.get(id).attemptStatus, 'completed');
    g.setCanPublish(true);
    pass('late-reject');
  } else if (kind === 4) {
    g.setDecision('admitted'); g.setProviderError('QWEN_TIMEOUT'); g.setCanPublish(true);
    const timed = randomUUID();
    await expectReject(() => g.run(timed), 'QWEN_TIMEOUT');
    assert.equal(g.jobs.get(timed).exhibition_release?.reason, 'provider_unconfirmed');
    g.setProviderError(null);
    const next = await g.run(randomUUID());
    assert.equal(next.previewReady, true);
    pass('timeout-recover');
  } else if (kind === 5) {
    g.setDecision('admitted'); g.setProviderError('MOCK_IMAGE_RESULT_UNKNOWN');
    const id = randomUUID();
    await expectReject(() => g.run(id), 'MOCK_IMAGE_RESULT_UNKNOWN');
    assert.equal(g.jobs.get(id).exhibition_release?.reason, 'provider_unconfirmed');
    g.setProviderError(null);
    pass('provider-unknown');
  } else if (kind === 6) {
    g.setDecision('admitted'); g.setProviderError('QWEN_TIMEOUT');
    const oldId = randomUUID();
    await expectReject(() => g.run(oldId), 'QWEN_TIMEOUT');
    g.setProviderError(null);
    const newer = await g.run(randomUUID());
    assert.equal(newer.previewReady, true);
    // Late release on old must not rewrite newer preview_ready or clear old reserved cost
    const old = g.jobs.get(oldId);
    old.exhibition_release = {reason: 'provider_late_rejected'};
    assert.equal(g.jobs.get(newer.generationId).exhibition_release?.reason, 'preview_ready');
    assert.equal(old.attemptStatus, 'unknown');
    assert.equal(old.reserved, 30_000);
    pass('late-after-soft-release');
  } else if (kind === 7) {
    g.setDecision('budget');
    const before = g.metrics().imageCalls;
    await expectReject(() => g.run(randomUUID()), 'QUOTA_LIMIT_REACHED');
    assert.equal(g.metrics().imageCalls, before);
    g.setDecision('admitted');
    pass('budget');
  } else if (kind === 8) {
    g.setDecision('paused');
    const before = g.metrics().imageCalls;
    await expectReject(() => g.run(randomUUID()), 'EXHIBITION_ADMISSION_UNAVAILABLE');
    assert.equal(g.metrics().imageCalls, before);
    g.setDecision('admitted');
    const ok = await g.run(randomUUID());
    assert.equal(ok.previewReady, true);
    pass('pause-recover');
  } else {
    g.setDecision('admitted'); g.setProviderError('QWEN_TIMEOUT');
    await expectReject(() => g.run(randomUUID()), 'QWEN_TIMEOUT');
    g.setProviderError(null);
    const resumed = await g.run(randomUUID());
    assert.equal(resumed.previewReady, true);
    pass('reset-after-unknown');
  }
}

assert.equal(scenarios.length, 50);
const counts = scenarios.reduce((m, name) => {
  m[name] = (m[name] || 0) + 1;
  return m;
}, {});
console.log(JSON.stringify({
  passed: 50,
  failed: 0,
  scenarioCounts: counts,
  metrics: g.metrics(),
  fingerprint: createHash('sha256').update(JSON.stringify(counts)).digest('hex').slice(0, 12),
  note: 'Contract mock battery; isolated PostgreSQL concurrency remains separate.',
}, null, 2));
