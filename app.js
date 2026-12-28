(function () {
  'use strict';

  const core = window.WhisperingBulkCopy;
  const recordings = core.MOCK_RECORDINGS;
  // Track selected IDs in selection order to prove output always follows table order.
  const selectedIds = [];

  const tbody = document.getElementById('recordings-tbody');
  const selectAllInput = document.getElementById('select-all');
  const selectionCountEl = document.getElementById('selection-count');
  const btnCopyLatest = document.getElementById('btn-copy-latest');
  const btnCopyAll = document.getElementById('btn-copy-all');
  const btnClear = document.getElementById('btn-clear');
  const btnSelectPreview = document.getElementById('btn-select-preview');
  const simulateErrorInput = document.getElementById('simulate-error');
  const statusBanner = document.getElementById('status-banner');
  const previewMeta = document.getElementById('preview-meta');
  const previewOutput = document.getElementById('preview-output');

  function showStatus(kind, text) {
    statusBanner.className = 'status-banner is-' + kind;
    statusBanner.textContent = text;
    statusBanner.hidden = false;
  }

  function updateSelectionUI() {
    const count = selectedIds.length;
    selectionCountEl.textContent = count + ' selected';
    selectAllInput.checked = count > 0 && count === recordings.length;
    selectAllInput.indeterminate = count > 0 && count < recordings.length;
    btnClear.disabled = count === 0;

    const rows = tbody.querySelectorAll('tr[data-recording-id]');
    for (const row of rows) {
      const id = row.getAttribute('data-recording-id');
      const checked = selectedIds.includes(id);
      row.classList.toggle('is-selected', checked);
      const box = row.querySelector('input[type="checkbox"]');
      if (box) box.checked = checked;
    }
  }

  function setSelected(id, checked) {
    const idx = selectedIds.indexOf(id);
    if (checked && idx === -1) selectedIds.push(id);
    if (!checked && idx !== -1) selectedIds.splice(idx, 1);
    updateSelectionUI();
  }

  function renderTable() {
    tbody.textContent = '';

    for (const rec of recordings) {
      const tr = document.createElement('tr');
      tr.setAttribute('data-recording-id', rec.id);

      const checkCell = document.createElement('td');
      checkCell.className = 'col-check';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = 'check-' + rec.id;
      checkbox.setAttribute('aria-label', 'Select ' + rec.title);
      checkbox.addEventListener('change', (event) => {
        setSelected(rec.id, event.target.checked);
      });
      checkCell.appendChild(checkbox);

      const titleCell = document.createElement('td');
      const label = document.createElement('label');
      label.className = 'rec-title';
      label.setAttribute('for', checkbox.id);
      label.textContent = rec.title;
      titleCell.appendChild(label);

      const usable = core.getSortedTranscripts(rec);
      const rawCount = Array.isArray(rec.transcripts) ? rec.transcripts.length : 0;
      const blankCount = rawCount - usable.length;

      if (usable.length > 0) {
        const details = document.createElement('details');
        details.className = 'rec-versions-detail';
        const summary = document.createElement('summary');
        summary.textContent =
          usable.length === 1
            ? 'View transcript'
            : 'View versions (newest first)';
        details.appendChild(summary);

        const list = document.createElement('ul');
        list.className = 'version-list';
        for (const t of usable) {
          const item = document.createElement('li');
          item.className = 'version-item';
          const meta = document.createElement('div');
          meta.className = 'version-meta';
          meta.textContent = core.formatTimestamp(t.createdAt) + ' | ' + (t.model || 'Unknown model');
          const text = document.createElement('p');
          text.className = 'version-text';
          text.textContent = t.text;
          item.appendChild(meta);
          item.appendChild(text);
          list.appendChild(item);
        }
        details.appendChild(list);
        titleCell.appendChild(details);
      } else if (blankCount > 0) {
        const note = document.createElement('div');
        note.className = 'version-meta';
        note.textContent =
          blankCount === 1
            ? '1 blank transcript ignored.'
            : blankCount + ' blank transcripts ignored.';
        titleCell.appendChild(note);
      }

      const timeCell = document.createElement('td');
      timeCell.className = 'col-time';
      timeCell.textContent = core.formatTimestamp(rec.recordedAt);

      const durationCell = document.createElement('td');
      durationCell.className = 'col-duration';
      durationCell.textContent = core.formatDuration(rec.durationSec);

      const versionsCell = document.createElement('td');
      versionsCell.className = 'col-versions';
      const badge = document.createElement('span');
      badge.className = 'version-badge' + (usable.length === 0 ? ' is-empty' : '');
      badge.textContent =
        usable.length === 0
          ? 'None'
          : usable.length === 1
            ? '1 version'
            : usable.length + ' versions';
      versionsCell.appendChild(badge);

      tr.appendChild(checkCell);
      tr.appendChild(titleCell);
      tr.appendChild(timeCell);
      tr.appendChild(durationCell);
      tr.appendChild(versionsCell);
      tbody.appendChild(tr);
    }
  }

  function getActiveClipboard() {
    if (simulateErrorInput.checked) {
      return {
        writeText: async () => {
          throw new Error('NotAllowedError: Simulated clipboard permission denied');
        },
      };
    }
    return typeof navigator !== 'undefined' ? navigator.clipboard : null;
  }

  async function handleCopy(mode) {
    const actionLabel = mode === 'latest' ? 'Copy transcripts' : 'Copy all transcripts';
    const result = await core.executeBulkCopy({
      mode,
      recordings,
      selectedIds: selectedIds.slice(),
      clipboard: getActiveClipboard(),
    });

    if (result.status === 'empty-selection' || result.status === 'no-transcripts') {
      showStatus('warning', result.message);
      previewMeta.textContent = actionLabel + ': clipboard was not changed.';
      previewOutput.value = '';
      return;
    }

    if (result.status === 'clipboard-error') {
      showStatus('error', result.message);
      previewMeta.textContent =
        actionLabel + ': clipboard write failed. Output is ready below.';
      previewOutput.value = result.text;
      return;
    }

    const kind = result.skippedCount > 0 ? 'warning' : 'success';
    showStatus(kind, result.message);
    previewMeta.textContent =
      actionLabel +
      ': ' +
      result.transcriptCount +
      ' ' +
      (result.transcriptCount === 1 ? 'transcript' : 'transcripts') +
      ' copied to clipboard.';
    previewOutput.value = result.text;
  }

  selectAllInput.addEventListener('change', (event) => {
    selectedIds.length = 0;
    if (event.target.checked) {
      for (const rec of recordings) selectedIds.push(rec.id);
    }
    updateSelectionUI();
  });

  btnClear.addEventListener('click', () => {
    selectedIds.length = 0;
    updateSelectionUI();
    statusBanner.hidden = true;
  });

  btnCopyLatest.addEventListener('click', () => handleCopy('latest'));
  btnCopyAll.addEventListener('click', () => handleCopy('all'));

  btnSelectPreview.addEventListener('click', () => {
    previewOutput.focus();
    previewOutput.select();
  });

  renderTable();
  updateSelectionUI();
})();
