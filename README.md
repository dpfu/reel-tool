# Reel Tool

**English** / [Deutsch](README.de.md)

**Version 0.4.0** / Transcribe short videos for research and teaching, jump to
a spoken word and add video frames to a transcript table. Audio, video and
speech recognition stay in your browser. No account required.

[Open Reel Tool](https://dpfu.github.io/reel-tool/) /
[Open on the University of Innsbruck network](http://germanistik-mediensprache.uibk.ac.at/reel-tool/)

## Choose a language

Use **DE** or **EN** to switch the interface at any time, even while editing.
For courses and workshops, share a direct link in
[English](https://dpfu.github.io/reel-tool/?lang=en) or
[German](https://dpfu.github.io/reel-tool/?lang=de).
A language link applies to that visit only. It preserves your saved preference.
Without a language link, Reel Tool uses your last manual choice, then the first
supported language in your browser preferences, then English.

Choose the **Spoken language** independently. The interface language controls
table labels and decimal separators in timestamps. For example, you can export
a German transcript with English headings. Switching languages preserves the
wording, frame associations and JSON data.

GitHub Pages and the university site use separate browser storage. To resume
work on a saved reel, use the same site and browser profile.

## Work with a video

1. Drag a file onto the page or choose **Open video**. Transcription supports
   clips up to two minutes and 128 MiB. **Recently opened** restores the video,
   transcript and frames. **Change video** returns to the start screen.
   **Delete** asks for confirmation before removing the browser copy and edits.
   Your original file stays on your device.
2. Select **Spoken language** (Auto-detect, German or English) and choose
   **Transcribe**. The first run asks you to **Download and start** the speech
   model (about 310 MB).
3. Click a word to jump to it. Each row has a play button for that passage.
   Press `/` to search. Enter jumps to the next match and Shift+Enter to the
   previous one.
4. Choose **Edit** to correct the transcript. Enter splits a row at the cursor.
   Backspace at the start of a row or Delete at the end merges adjacent rows.
   **Done** applies your changes and **Discard** cancels the current edit.
5. Use **Capture frame** to attach the current frame to a passage. The table
   shows one frame per passage and underlines the corresponding word. Click a
   word first to pin the frame to it. Between words, the nearer word is used.
   **Frame size** also sets the width in copied and saved tables. Click a frame
   to return to its timestamp. Its menu lets you adjust the time, save a PNG
   or remove the frame.
6. Choose **⋯ → Crop** on a frame. Draw a rectangle on the full frame, move it
   or adjust the corners. The arrow keys move the focused rectangle or corner.
   Hold Shift for larger steps. Check the transcript preview and choose **Apply**.
   **Full frame → Apply** undoes a crop. **Cancel** discards your changes.
   Cropping preserves the timestamp and word association.
7. Copy or save the table, plain text or JSON. Paste the table into Word or
   Writer to include start and end times, wording and frames. Cropped frames
   carry a **Cropped** label and timestamp in the app and in the table export.
   **Save PNG** exports the selected area at source resolution. Plain text
   omits frame annotations.

Check the transcript against the recording. Speech recognition and word
boundaries are estimates. Splits follow word timestamps. For inserted words
and splits within a word, Reel Tool interpolates times and marks them
`timeEstimated` in JSON. JSON also includes the original model segments.

## Local data

Reel Tool stores the media file as a blob in IndexedDB and sorts recent files by
the last time they were opened. For older transcripts, select the original file
once to save the video. If storage is full, you can still play the original file.

The transcript, frame times (`stills`, in seconds), associated word starts
(`stillWordTimes`) and applied edits are stored in localStorage. A SHA-256
fingerprint identifies a file even if you rename it. The optional `stillCrops`
field maps frame times to four boundaries (`left`, `top`, `right`, `bottom`),
each a fraction from 0 to 1 measured from the top left. Missing entries use
the entire frame.

Reopening a reel reconstructs its frames from the video. HTML tables embed the
images. Video data stays on your device and is separate from the transcript
record. Clearing site data removes local copies. Keep your original file and
use **Save JSON** to back up transcript data first.

## Run locally

Use Python 3.8 or later and a current desktop browser. In the project folder,
install the model once and start the local server.

```sh
python3 scripts/prepare_model.py
python3 serve.py
```

[Open the local app](http://127.0.0.1:8791/). On macOS, you can also double-click
`start.command` to start the prepared server. Once the model is installed,
the local app works offline.

## Host the static site

After installing the model, build from a Git checkout.

```sh
python3 scripts/build_site.py dist/reel-tool
```

Serve the output directory over HTTP or HTTPS, including under a path such as
`/reel-tool/`. The build includes verified model weights. There is no upload or
inference endpoint. Serve JavaScript modules as JavaScript and WASM as
`application/wasm`. The headers `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp` enable up to four WASM threads.
Without cross-origin isolation the app uses one thread. Over HTTP a local
SHA-256 worker identifies files and IndexedDB caches model weights. Browsers
separate HTTP and HTTPS storage. See the [university host configuration](deploy/reel-tool.nginx.conf).

## Development and publishing

[UIBK GitLab](https://git.uibk.ac.at/c608169/reel-tool) is the upstream
repository. Push changes and tags there. GitLab mirrors branches and tags to
[GitHub](https://github.com/dpfu/reel-tool).

Each push to `main` triggers the [Pages workflow](https://github.com/dpfu/reel-tool/actions/workflows/pages.yml).
It runs tests, downloads the pinned model, verifies SHA-256 checksums and
publishes the static site. The university portal is updated separately and may
run a different version.

Never publish research media, extracts, transcripts, annotations or identifying
metadata, including in Git history, issues or screenshots. Use synthetic data
outside the checkout. Review each outgoing diff and explicitly list approved
application files in `deploy/public-files.txt`.

Stable fixes go to `main`. Develop the timeline on `experimental` and test
changes independently. Its source is public. Only a reviewed revision pinned
on `main` is published at [Experimental](https://dpfu.github.io/reel-tool/experimental/).
The two apps keep separate recent lists and analyses in the same browser origin.
Export important work before testing changes.

To update the preview, test and push the experimental commit to GitLab, then
confirm that GitHub has mirrored it. On `main`, put its full commit ID in
[`deploy/experimental.rev`](deploy/experimental.rev). With that commit fetched
and the speech model installed, run `python3 scripts/build_pages.py dist/pages`
using a fresh output directory. Review both sites before pushing the pin.
To roll back, restore the previous ID. Ordinary fixes leave the pin alone.
`build_site.py` continues to build only the checked-out app.

The [English](demo/locales/en.js) and [German](demo/locales/de.js) catalogs
share keys and placeholders. Run `node --test tests/*.test.mjs` to check the
catalogs, language selection and data handling.

## License and technology

Application code © 2026 Daniel Pfurtscheller, [GPL-3.0-only](LICENSE).
See [third-party notices](demo/THIRD-PARTY-NOTICES.md) for the model, runtime,
fonts and icons. CPU inference uses Cohere Transcribe 2 Nano, the Earshot port
and ONNX Runtime Web. [Model revision and checksums](demo/model-provenance.json).
