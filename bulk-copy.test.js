'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MOCK_RECORDINGS,
  formatTimestamp,
  formatDuration,
  getSortedTranscripts,
  buildLatestTranscriptsPayload,
  buildAllTranscriptsPayload,
  executeBulkCopy,
} = require('./bulk-copy.js');

function createMockClipboard(failWith) {
  const writes = [];
  return {
    writes,
    async writeText(value) {
      if (failWith) throw failWith;
      writes.push(value);
    },
  };
}

test('formatTimestamp outputs deterministic UTC or safe fallback', () => {
  assert.equal(formatTimestamp('2026-12-28T09:14:00Z'), '2026-12-28 09:14:00 UTC');
  assert.equal(formatTimestamp('not-a-date'), 'not-a-date');
  assert.equal(formatTimestamp(''), 'Unknown time');
  assert.equal(formatTimestamp(null), 'Unknown time');
});

test('formatDuration handles positive, zero, negative, and non-finite inputs', () => {
  assert.equal(formatDuration(42), '0:42');
  assert.equal(formatDuration(64), '1:04');
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(-5), '0:00');
  assert.equal(formatDuration(NaN), '0:00');
});

test('getSortedTranscripts returns newest first and drops blank entries', () => {
  const sorted = getSortedTranscripts(MOCK_RECORDINGS[0]);
  assert.deepEqual(
    sorted.map((t) => t.id),
    ['tr-101-c', 'tr-101-b', 'tr-101-a']
  );

  assert.equal(getSortedTranscripts(MOCK_RECORDINGS[2]).length, 0);
  assert.equal(getSortedTranscripts(MOCK_RECORDINGS[4]).length, 0);
});

test('empty selection returns warning status and does not write to clipboard', async () => {
  const clipboard = createMockClipboard();
  const resAll = await executeBulkCopy({
    mode: 'all',
    recordings: MOCK_RECORDINGS,
    selectedIds: [],
    clipboard,
  });
  const resLatest = await executeBulkCopy({
    mode: 'latest',
    recordings: MOCK_RECORDINGS,
    selectedIds: [],
    clipboard,
  });

  assert.equal(resAll.status, 'empty-selection');
  assert.equal(resAll.copied, false);
  assert.equal(resLatest.status, 'empty-selection');
  assert.equal(resLatest.copied, false);
  assert.equal(clipboard.writes.length, 0);
});

test('existing Copy transcripts mode keeps latest-only behavior', async () => {
  const clipboard = createMockClipboard();
  const res = await executeBulkCopy({
    mode: 'latest',
    recordings: MOCK_RECORDINGS,
    selectedIds: ['rec-104', 'rec-101'],
    clipboard,
  });

  assert.equal(res.status, 'copied');
  assert.equal(res.copied, true);
  assert.equal(res.includedCount, 2);
  assert.equal(res.transcriptCount, 2);
  assert.equal(res.skippedCount, 0);

  // Table order: rec-101 before rec-104; newest text only, no headings/labels.
  const expected = [
    'Check whether the local queue flushes before retrying failed uploads when reconnecting.',
    'Keep "Copy transcripts" as is so existing muscle memory stays intact. Add "Copy all transcripts" right beside it.',
  ].join('\n\n');
  assert.equal(clipboard.writes[0], expected);
});

test('Copy all transcripts groups by recording in table order, versions newest first', async () => {
  const clipboard = createMockClipboard();
  const res = await executeBulkCopy({
    mode: 'all',
    recordings: MOCK_RECORDINGS,
    // Intentionally pass out of table order + duplicate ID
    selectedIds: ['rec-104', 'rec-101', 'rec-101'],
    clipboard,
  });

  assert.equal(res.status, 'copied');
  assert.equal(res.includedCount, 2);
  assert.equal(res.transcriptCount, 5);
  assert.equal(res.skippedCount, 0);

  const text = clipboard.writes[0];
  const idx101 = text.indexOf('## Standup note: sync delay');
  const idx104 = text.indexOf('## Design feedback: bulk copy label');
  assert.ok(idx101 !== -1 && idx104 !== -1 && idx101 < idx104);

  // Verify newest-first inside rec-101
  const v1 = text.indexOf('[2026-12-28 09:18:30 UTC | distil-whisper-en]');
  const v2 = text.indexOf('[2026-12-28 09:16:08 UTC | whisper-large-v3-turbo]');
  const v3 = text.indexOf('[2026-12-28 09:14:46 UTC | whisper-1]');
  assert.ok(v1 !== -1 && v2 !== -1 && v3 !== -1);
  assert.ok(v1 < v2 && v2 < v3);

  // Verify newest-first inside rec-104
  const d1 = text.indexOf('[2026-12-28 11:24:05 UTC | whisper-large-v3]');
  const d2 = text.indexOf('[2026-12-28 11:21:12 UTC | whisper-1]');
  assert.ok(d1 !== -1 && d2 !== -1 && d1 < d2);
});

test('mixed selection skips recordings with no usable transcripts and reports count', async () => {
  const clipboard = createMockClipboard();
  const res = await executeBulkCopy({
    mode: 'all',
    recordings: MOCK_RECORDINGS,
    selectedIds: ['rec-102', 'rec-103', 'rec-105'],
    clipboard,
  });

  assert.equal(res.status, 'copied');
  assert.equal(res.includedCount, 1);
  assert.equal(res.transcriptCount, 1);
  assert.equal(res.skippedCount, 2);
  assert.match(res.message, /2 skipped with no transcripts/);
  assert.equal(clipboard.writes.length, 1);
  assert.ok(!clipboard.writes[0].includes('Microphone check'));
  assert.ok(!clipboard.writes[0].includes('Unprocessed field note'));
});

test('selection where no recording has usable transcripts does not write to clipboard', async () => {
  const clipboard = createMockClipboard();
  const res = await executeBulkCopy({
    mode: 'all',
    recordings: MOCK_RECORDINGS,
    selectedIds: ['rec-103', 'rec-105'],
    clipboard,
  });

  assert.equal(res.status, 'no-transcripts');
  assert.equal(res.copied, false);
  assert.equal(res.skippedCount, 2);
  assert.equal(clipboard.writes.length, 0);
  assert.match(res.message, /Nothing was copied/);
});

test('clipboard write rejection returns structured error without throwing', async () => {
  const clipboard = createMockClipboard(new Error('Permission denied'));
  const res = await executeBulkCopy({
    mode: 'all',
    recordings: MOCK_RECORDINGS,
    selectedIds: ['rec-102'],
    clipboard,
  });

  assert.equal(res.status, 'clipboard-error');
  assert.equal(res.copied, false);
  assert.equal(res.error, 'Permission denied');
  assert.match(res.message, /Permission denied/);
  assert.ok(res.text.includes('parakeet-tdt-0.6b'));
});

test('missing clipboard API returns clipboard-error with preview text intact', async () => {
  const res = await executeBulkCopy({
    mode: 'all',
    recordings: MOCK_RECORDINGS,
    selectedIds: ['rec-102'],
    clipboard: null,
  });

  assert.equal(res.status, 'clipboard-error');
  assert.equal(res.copied, false);
  assert.equal(res.error, 'Clipboard API unavailable');
  assert.ok(res.text.length > 0);
});

test('missing model name falls back cleanly and equal timestamps keep stable order', () => {
  const custom = [
    {
      id: 'x',
      title: 'Edge case recording',
      recordedAt: '2026-12-28T12:00:00Z',
      transcripts: [
        { id: 'a', model: '  ', createdAt: '2026-12-28T12:01:00Z', text: 'First entry' },
        { id: 'b', createdAt: '2026-12-28T12:01:00Z', text: 'Second entry' },
        { id: 'c', model: 'bad-time-model', createdAt: 'invalid', text: 'Third entry' },
      ],
    },
  ];
  const payload = buildAllTranscriptsPayload(custom, ['x']);
  assert.equal(payload.status, 'ready');
  assert.equal(payload.transcriptCount, 3);
  const firstIdx = payload.text.indexOf('First entry');
  const secondIdx = payload.text.indexOf('Second entry');
  const thirdIdx = payload.text.indexOf('Third entry');
  assert.ok(firstIdx < secondIdx && secondIdx < thirdIdx);
  assert.equal(
    (payload.text.match(/Unknown model/g) || []).length,
    2
  );
  assert.equal(buildLatestTranscriptsPayload(custom, ['x']).text, 'First entry');
});

test('selection containing only unknown IDs behaves like empty selection', () => {
  const payload = buildAllTranscriptsPayload(MOCK_RECORDINGS, ['does-not-exist']);
  assert.equal(payload.status, 'empty-selection');
  assert.equal(payload.text, '');
});
