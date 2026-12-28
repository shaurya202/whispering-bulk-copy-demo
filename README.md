# Whispering Bulk-Copy Standalone Demo

> Independent prototype for internship outreach, not an upstream contribution.
>
> This folder is a mock-data demo exploring [EpicenterHQ/epicenter#2641](https://github.com/EpicenterHQ/epicenter/issues/2641) (*"feat(whispering): copy all transcripts for selected recordings"*). It is not affiliated with, endorsed by, or submitted to the upstream Epicenter repository.

## What it does

`Copy transcripts` keeps the existing behavior: it copies only the newest usable transcript per selected recording, separated by blank lines, with no headings or model labels.

`Copy all transcripts` adds the behavior proposed in #2641. It copies every usable transcript version for the selected recordings, grouped by recording in table order (regardless of the order you checked them) and sorted newest first within each recording. Each version is labeled with its UTC creation time and model name.

Edge cases are handled explicitly:

- Empty selections show a warning and do not write to the clipboard.
- Selected recordings with no transcripts (or only blank, whitespace-only entries) are skipped, and the status message reports how many were skipped.
- If none of the selected recordings have usable transcripts, the demo shows a clear message and does not write to the clipboard.
- Clipboard errors (permission denied, missing Clipboard API, or the simulated error toggle) never throw uncaught errors; they show an error banner and leave the formatted text in the preview box for manual copying.

## Mock data

All recordings and transcripts in `bulk-copy.js` (`MOCK_RECORDINGS`) are synthetic fixtures:

- `rec-101` has 3 transcript versions stored out of chronological order.
- `rec-102` has 1 transcript version.
- `rec-103` is a silent recording with no transcripts.
- `rec-104` has 2 transcript versions.
- `rec-105` has 1 whitespace-only transcript entry (ignored as blank).

## Files

- `index.html`: standalone page layout with no build step or external dependencies (works from `file://` or localhost).
- `styles.css`: layout, accessible focus styles, and status banner styling.
- `app.js`: DOM wiring between the Recordings table, preview pane, and `bulk-copy.js`.
- `bulk-copy.js`: formatting, sorting, selection, clipboard wrapper, and mock data (`module.exports` in Node, `window.WhisperingBulkCopy` in browsers).
- `bulk-copy.test.js`: unit tests using Node's built-in `node:test` and `node:assert/strict`.

## Run locally

No packages need to be installed.

To open the demo, double-click `index.html`, or serve this folder locally with Python:

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8000/index.html`.

To run the unit tests (requires Node.js with `node:test`):

```bash
node --test bulk-copy.test.js
```

## Limitations

This prototype is not integrated into Whispering. It uses plain HTML, CSS, JS, and mock data instead of Whispering's Svelte components (`RecordingList.svelte`) or collection helpers (`recording-collection.ts`).

Browsers restrict `navigator.clipboard.writeText` on non-secure origins, including `file://` in some browsers. When clipboard access is unavailable or denied, the demo reports the error and leaves the formatted text selectable in the Output preview box.

Timestamps are formatted in UTC (`YYYY-MM-DD HH:MM:SS UTC`) rather than local browser time so test output stays consistent across machines. The `Simulate clipboard error` checkbox rejects `writeText` on purpose so you can test the error state interactively; real OS clipboard permissions still vary by browser.

Recordings live read-only in memory, with no file persistence, search, filtering, sorting controls, or audio playback.
