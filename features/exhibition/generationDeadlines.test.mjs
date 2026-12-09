import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROVIDER_TIMEOUT_MS,
  EXHIBITION_FETCH_TIMEOUT_MS,
  EXHIBITION_SETTLEMENT_MARGIN_MS,
  EXHIBITION_VISIBLE_TIMEOUT_MS,
  exhibitionDeadlineExceeded,
  isExhibitionTerminalTimeoutKind,
  remainingProviderTimeoutMs,
  resolveExhibitionDeadlineAt,
} from './generationDeadlines.js';

test('exhibition visible deadline is 90s and fetch keeps a settlement margin',()=>{
  assert.equal(EXHIBITION_VISIBLE_TIMEOUT_MS,90_000);
  assert.equal(EXHIBITION_SETTLEMENT_MARGIN_MS,15_000);
  assert.equal(EXHIBITION_FETCH_TIMEOUT_MS,105_000);
  assert.equal(DEFAULT_PROVIDER_TIMEOUT_MS,120_000);
});

test('remaining provider timeout shrinks toward the visible deadline without going below 1s',()=>{
  const deadline=1_000_000;
  assert.equal(remainingProviderTimeoutMs(deadline,deadline-30_000),30_000);
  assert.equal(remainingProviderTimeoutMs(deadline,deadline-500),1_000);
  assert.equal(remainingProviderTimeoutMs(deadline,deadline+5_000),1_000);
  assert.equal(remainingProviderTimeoutMs(null),DEFAULT_PROVIDER_TIMEOUT_MS);
});

test('deadline exceeded is strict and does not fire before the visible boundary',()=>{
  const deadline=5_000_000;
  assert.equal(exhibitionDeadlineExceeded(deadline,deadline-1),false);
  assert.equal(exhibitionDeadlineExceeded(deadline,deadline),true);
  assert.equal(exhibitionDeadlineExceeded(undefined,deadline),false);
});

test('resolveExhibitionDeadlineAt prefers a sane client deadline and rejects skew',()=>{
  const now=10_000_000;
  assert.equal(resolveExhibitionDeadlineAt(String(now+60_000),now),now+60_000);
  assert.equal(resolveExhibitionDeadlineAt('not-a-number',now),now+EXHIBITION_VISIBLE_TIMEOUT_MS);
  assert.equal(resolveExhibitionDeadlineAt(String(now-60_000),now),now+EXHIBITION_VISIBLE_TIMEOUT_MS);
  assert.equal(resolveExhibitionDeadlineAt(String(now+EXHIBITION_VISIBLE_TIMEOUT_MS+60_000),now),
    now+EXHIBITION_VISIBLE_TIMEOUT_MS);
  assert.equal(isExhibitionTerminalTimeoutKind('request_timeout'),true);
  assert.equal(isExhibitionTerminalTimeoutKind('offline'),false);
});
