(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.WhisperingBulkCopy = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  // Deterministic mock recordings modeled after Whispering's Recordings list
  const MOCK_RECORDINGS = [
    {
      id: 'rec-101',
      title: 'Standup note: sync delay',
      recordedAt: '2026-12-28T09:14:00Z',
      durationSec: 42,
      transcripts: [
        {
          id: 'tr-101-b',
          model: 'whisper-large-v3-turbo',
          createdAt: '2026-12-28T09:16:08Z',
          text: 'Check whether the local queue flushes before retrying failed uploads on reconnect.',
        },
        {
          id: 'tr-101-a',
          model: 'whisper-1',
          createdAt: '2026-12-28T09:14:46Z',
          text: 'Check whether the local queue flushes before retry failed upload on reconnect.',
        },
        {
          id: 'tr-101-c',
          model: 'distil-whisper-en',
          createdAt: '2026-12-28T09:18:30Z',
          text: 'Check whether the local queue flushes before retrying failed uploads when reconnecting.',
        },
      ],
    },
    {
      id: 'rec-102',
      title: 'Quick voice memo: demo checklist',
      recordedAt: '2026-12-28T10:02:15Z',
      durationSec: 18,
      transcripts: [
        {
          id: 'tr-102-a',
          model: 'parakeet-tdt-0.6b',
          createdAt: '2026-12-28T10:02:40Z',
          text: 'Remember to test empty selection, skipped recordings, and clipboard write rejection.',
        },
      ],
    },
    {
      id: 'rec-103',
      title: 'Microphone check (silent)',
      recordedAt: '2026-12-28T10:35:00Z',
      durationSec: 6,
      transcripts: [],
    },
    {
      id: 'rec-104',
      title: 'Design feedback: bulk copy label',
      recordedAt: '2026-12-28T11:20:00Z',
      durationSec: 64,
      transcripts: [
        {
          id: 'tr-104-a',
          model: 'whisper-1',
          createdAt: '2026-12-28T11:21:12Z',
          text: 'Keep Copy transcripts as is so existing muscle memory works. Put Copy all transcripts next to it.',
        },
        {
          id: 'tr-104-b',
          model: 'whisper-large-v3',
          createdAt: '2026-12-28T11:24:05Z',
          text: 'Keep "Copy transcripts" as is so existing muscle memory stays intact. Add "Copy all transcripts" right beside it.',
        },
      ],
    },
    {
      id: 'rec-105',
      title: 'Unprocessed field note',
      recordedAt: '2026-12-28T13:05:45Z',
      durationSec: 27,
      transcripts: [
        {
          id: 'tr-105-blank',
          model: 'whisper-1',
          createdAt: '2026-12-28T13:06:10Z',
          text: '   \n  ',
        },
      ],
    },
  ];

  /**
   * Formats an ISO timestamp deterministically in UTC so output is identical across machines.
   * Falls back to the raw string (or "Unknown time") if invalid.
   */
  function formatTimestamp(isoString) {
    if (!isoString || typeof isoString !== 'string') return 'Unknown time';
    const ms = Date.parse(isoString);
    if (Number.isNaN(ms)) return isoString.trim() || 'Unknown time';
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return (
      d.getUTCFullYear() +
      '-' +
      pad(d.getUTCMonth() + 1) +
      '-' +
      pad(d.getUTCDate()) +
      ' ' +
      pad(d.getUTCHours()) +
      ':' +
      pad(d.getUTCMinutes()) +
      ':' +
      pad(d.getUTCSeconds()) +
      ' UTC'
    );
  }

  function formatDuration(seconds) {
    const safe = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return mins + ':' + String(secs).padStart(2, '0');
  }

  function parseTime(isoString) {
    const ms = Date.parse(isoString);
    return Number.isNaN(ms) ? 0 : ms;
  }

  /**
   * Filters usable transcripts (non-empty text) and sorts newest first.
   * Equal timestamps fall back to original order (ES2019+ stable sort).
   */
  function getSortedTranscripts(recording) {
    const list = Array.isArray(recording && recording.transcripts)
      ? recording.transcripts
      : [];
    return list
      .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
      .slice()
      .sort((a, b) => parseTime(b.createdAt) - parseTime(a.createdAt));
  }

  function getSelectedInTableOrder(recordings, selectedIds) {
    const idSet = new Set(selectedIds || []);
    return (recordings || []).filter((rec) => rec && idSet.has(rec.id));
  }

  /**
   * Existing bulk-copy behavior: newest transcript text per selected recording,
   * separated by blank lines. Recordings without usable transcripts are skipped.
   */
  function buildLatestTranscriptsPayload(recordings, selectedIds) {
    const selected = getSelectedInTableOrder(recordings, selectedIds);
    if (selected.length === 0) {
      return {
        status: 'empty-selection',
        text: '',
        includedCount: 0,
        skippedCount: 0,
        transcriptCount: 0,
        message: 'Select at least one recording before copying transcripts.',
      };
    }

    const parts = [];
    let skippedCount = 0;

    for (const rec of selected) {
      const sorted = getSortedTranscripts(rec);
      if (sorted.length === 0) {
        skippedCount += 1;
        continue;
      }
      parts.push(sorted[0].text.trim());
    }

    if (parts.length === 0) {
      return {
        status: 'no-transcripts',
        text: '',
        includedCount: 0,
        skippedCount,
        transcriptCount: 0,
        message:
          'None of the ' +
          selected.length +
          ' selected ' +
          (selected.length === 1 ? 'recording has' : 'recordings have') +
          ' transcripts. Nothing was copied.',
      };
    }

    const skipNote =
      skippedCount > 0
        ? ' (' + skippedCount + ' skipped with no transcripts)'
        : '';

    return {
      status: 'ready',
      text: parts.join('\n\n'),
      includedCount: parts.length,
      skippedCount,
      transcriptCount: parts.length,
      message:
        'Copied latest transcript for ' +
        parts.length +
        ' ' +
        (parts.length === 1 ? 'recording' : 'recordings') +
        skipNote +
        '.',
    };
  }

  /**
   * Issue #2641 bulk-copy behavior: every usable transcript version for each
   * selected recording, grouped in table order, newest version first, labeled
   * with creation time and model.
   */
  function buildAllTranscriptsPayload(recordings, selectedIds) {
    const selected = getSelectedInTableOrder(recordings, selectedIds);
    if (selected.length === 0) {
      return {
        status: 'empty-selection',
        text: '',
        includedCount: 0,
        skippedCount: 0,
        transcriptCount: 0,
        message: 'Select at least one recording before copying all transcripts.',
      };
    }

    const groups = [];
    let skippedCount = 0;
    let transcriptCount = 0;

    for (const rec of selected) {
      const sorted = getSortedTranscripts(rec);
      if (sorted.length === 0) {
        skippedCount += 1;
        continue;
      }

      const heading =
        '## ' + (rec.title || rec.id) + ' (' + formatTimestamp(rec.recordedAt) + ')';
      const versionBlocks = sorted.map((t) => {
        const model =
          typeof t.model === 'string' && t.model.trim()
            ? t.model.trim()
            : 'Unknown model';
        return '[' + formatTimestamp(t.createdAt) + ' | ' + model + ']\n' + t.text.trim();
      });

      groups.push(heading + '\n\n' + versionBlocks.join('\n\n'));
      transcriptCount += sorted.length;
    }

    if (groups.length === 0) {
      return {
        status: 'no-transcripts',
        text: '',
        includedCount: 0,
        skippedCount,
        transcriptCount: 0,
        message:
          'None of the ' +
          selected.length +
          ' selected ' +
          (selected.length === 1 ? 'recording has' : 'recordings have') +
          ' transcripts. Nothing was copied.',
      };
    }

    const skipNote =
      skippedCount > 0
        ? ' (' + skippedCount + ' skipped with no transcripts)'
        : '';

    return {
      status: 'ready',
      text: groups.join('\n\n---\n\n'),
      includedCount: groups.length,
      skippedCount,
      transcriptCount,
      message:
        'Copied ' +
        transcriptCount +
        ' ' +
        (transcriptCount === 1 ? 'transcript' : 'transcripts') +
        ' across ' +
        groups.length +
        ' ' +
        (groups.length === 1 ? 'recording' : 'recordings') +
        skipNote +
        '.',
    };
  }

  /**
   * Builds the payload and writes to the clipboard only when status === 'ready'.
   * Never throws on clipboard errors; returns a structured result for the UI.
   */
  async function executeBulkCopy(options) {
    const mode = options && options.mode === 'latest' ? 'latest' : 'all';
    const recordings = (options && options.recordings) || [];
    const selectedIds = (options && options.selectedIds) || [];
    const clipboard =
      options && Object.prototype.hasOwnProperty.call(options, 'clipboard')
        ? options.clipboard
        : typeof navigator !== 'undefined'
          ? navigator.clipboard
          : null;

    const payload =
      mode === 'latest'
        ? buildLatestTranscriptsPayload(recordings, selectedIds)
        : buildAllTranscriptsPayload(recordings, selectedIds);

    if (payload.status !== 'ready') {
      return Object.assign({}, payload, { copied: false, error: null });
    }

    if (!clipboard || typeof clipboard.writeText !== 'function') {
      return Object.assign({}, payload, {
        status: 'clipboard-error',
        copied: false,
        error: 'Clipboard API unavailable',
        message:
          'Clipboard access is unavailable here. Copy the text from the preview box instead.',
      });
    }

    try {
      await clipboard.writeText(payload.text);
      return Object.assign({}, payload, {
        status: 'copied',
        copied: true,
        error: null,
      });
    } catch (err) {
      const reason =
        err && typeof err.message === 'string' && err.message.trim()
          ? err.message.trim()
          : 'Permission denied or clipboard blocked';
      return Object.assign({}, payload, {
        status: 'clipboard-error',
        copied: false,
        error: reason,
        message:
          'Clipboard write failed: ' +
          reason +
          '. Copy the text from the preview box instead.',
      });
    }
  }

  return {
    MOCK_RECORDINGS,
    formatTimestamp,
    formatDuration,
    getSortedTranscripts,
    buildLatestTranscriptsPayload,
    buildAllTranscriptsPayload,
    executeBulkCopy,
  };
});
