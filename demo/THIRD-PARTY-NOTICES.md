# Reel Tool · Third-party notices

Reel Tool uses the following third-party work:

- **Earshot**, Robert Wittams, Apache-2.0: https://github.com/rjwittams/earshot
  Source snapshot `1fae563` (downloaded 2026-12-10). The nine inference modules
  in `vendor/earshot/` and the tokenizer/mel assets derive from that snapshot.
  Local changes: replace the ONNX Runtime CDN import and WASM path with local,
  WASM-only runtime files; omit source maps. See `vendor/earshot/LICENSE`.
  The Reeltool interface, worker orchestration, overlap handling and static
  server are application code.
- **Cohere Transcribe 2 Nano**, Cohere Labs, Apache-2.0:
  https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano
  ONNX Q4 conversion by Robert Wittams:
  https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4
  Pinned revision `9cc0018099d977756fb517f2f03c118a7661b661`.
  `model-provenance.json` records sizes and SHA-256 for the six WASM model
  files (307,818,325 bytes). All six were verified after download.
- **ONNX Runtime Web 1.31.1**, Microsoft, MIT:
  https://github.com/microsoft/onnxruntime
  The bundled ES modules use the .js extension for static HTTP servers.
  Runtime license: `vendor/ort/LICENSE`. See also `vendor/ort/ThirdPartyNotices.txt`.
- **js-sha256 0.11.1**, Chen, Yi-Cyuan, MIT:
  https://github.com/emn178/js-sha256
  The unmodified browser script
  hashes media on HTTP. See `vendor/js-sha256/LICENSE.txt`.

The user interface bundles IBM Plex Sans and IBM Plex Mono by IBM under
the SIL Open Font License 1.1 (assets/ui/fonts/ibm-plex-OFL.txt), and icons
from lucide-react 1.46.0 (assets/ui/icons/LICENSE). Interface styling was
informed by https://github.com/dpfu/video-board. Reel Tool brand graphics © 2026 Daniel Pfurtscheller.

- **Mediabunny 1.66.7**, Vanilagy and contributors, MPL-2.0. Reel Tool uses the unmodified browser module to read presentation timestamps from a local video. [Source distribution](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.7.tgz) and [license](vendor/mediabunny/LICENSE).
