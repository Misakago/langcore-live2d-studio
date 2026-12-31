import assert from 'node:assert/strict';
import test from 'node:test';
import { loadStudioTranslations } from './studioTranslations.mjs';
import { EXTENSION_HUB_COPY } from '../src/packages/packageI18n.ts';
import { ALL_PLUGIN_PERMISSIONS } from '../src/packages/packageProtocol.ts';

const EXPECTED_LOCALES = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko'].sort();

function checkMessages(value, reference, path) {
  assert.equal(typeof value, typeof reference, path);
  if (typeof value === 'function') return; // Formatted messages are exercised with arguments below.
  if (typeof value === 'string') {
    assert.ok(value.trim(), `${path} is empty`);
    return;
  }
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), path);
  const keys = Object.keys(value).sort();
  assert.ok(keys.length, `${path} is empty`);
  assert.deepEqual(keys, Object.keys(reference).sort(), path);
  for (const key of keys) checkMessages(value[key], reference[key], `${path}.${key}`);
}

function assertDictionaryParity(dictionaries) {
  assert.deepEqual(Object.keys(dictionaries).sort(), EXPECTED_LOCALES);
  for (const locale of EXPECTED_LOCALES) {
    checkMessages(dictionaries[locale], dictionaries['zh-CN'], locale);
  }
}

test('Studio supplies the same non-empty messages in all 5 locales', async () => {
  const { locales, dictionaries } = await loadStudioTranslations();
  assert.deepEqual(locales.sort(), EXPECTED_LOCALES);
  assertDictionaryParity(dictionaries);
});

test('Extension Hub explicitly defines every locale, permission and interpolated message', () => {
  assertDictionaryParity(EXTENSION_HUB_COPY);
  assert.equal(new Set(Object.values(EXTENSION_HUB_COPY)).size, EXPECTED_LOCALES.length);
  for (const locale of EXPECTED_LOCALES) {
    const copy = EXTENSION_HUB_COPY[locale];
    assert.deepEqual(Object.keys(copy.permissions).sort(), [...ALL_PLUGIN_PERMISSIONS].sort(), locale);
    for (const permission of ALL_PLUGIN_PERMISSIONS) {
      assert.ok(copy.permissions[permission].trim(), `${locale} ${permission}`);
    }
    assert.ok(copy.shareHint('owner/repo').includes('?pkg=owner/repo'), locale);
    const { assembler } = copy;
    const { errors, warnings } = assembler;
    for (const value of [
      copy.localPackArchiveTooLarge(32), copy.localPackFileTooLarge('face.png', 8),
      copy.localPackTotalTooLarge(64), copy.localPackTooManyFiles(300),
      assembler.packIdPreview('avatar'), assembler.layerCount(2, 3), assembler.downloadedToast('avatar.zip'),
      errors.TOO_MANY_PARTS(129, 128), errors.CANVAS_TOO_LARGE('face.png', 5000, 3000, 4096),
      errors.CANVAS_MISMATCH('640×480'), errors.EMPTY_LAYER('face.png'), errors.INVALID_RGBA('face.png'),
      errors.UNSUPPORTED_FILE('face.txt'), errors.DECODE_FAILED('face.png'),
      warnings.DUPLICATE_ROLE('face.png', 'face_base'), warnings.MULTIPLE_FACE_BASE('face.png', 'face_base'),
    ]) {
      assert.ok(typeof value === 'string' && value.trim(), `${locale} has an empty formatted message`);
    }
  }
});
