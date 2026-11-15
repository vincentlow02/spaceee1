import test from 'node:test';
import assert from 'node:assert/strict';
import {locales,messages} from './messages.js';

function flattenMessages(value,prefix = '') {
  return Object.entries(value).flatMap(([key,message]) => (
    typeof message === 'string'
      ? [[`${prefix}${key}`,message]]
      : flattenMessages(message,`${prefix}${key}.`)
  ));
}

function placeholders(message) {
  return [...message.matchAll(/\{([^}]+)\}/g)].map(([,name]) => name).sort();
}

test('every supported locale has the same interface message keys and placeholders',() => {
  const english = flattenMessages(messages.en);
  for (const locale of locales.slice(1)) {
    const translated = new Map(flattenMessages(messages[locale]));
    assert.deepEqual([...translated.keys()].sort(),english.map(([key]) => key).sort(),`${locale} message keys`);
    for (const [key,message] of english) {
      assert.deepEqual(placeholders(translated.get(key)),placeholders(message),`${locale} placeholders for ${key}`);
    }
  }
});

test('the language selector includes English, Japanese, and Simplified Chinese',() => {
  assert.deepEqual(locales,['en','ja','zh-CN']);
});
