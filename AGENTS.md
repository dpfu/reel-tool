# Reel Tool

- Never commit, push or publish research media or material derived from them. This applies to every branch, history, tests, documentation, issues, releases and deployment. Keep recordings, stills, masks, transcripts, OCR, annotations, identifying filenames, URLs and IDs outside the checkout. Use synthetic inputs outside the checkout for QA.
- Review paths and contents before staging explicit files. Check embedded data and hard-coded examples in source and assets. Review the staged diff and all outgoing commits. Ignore rules and build allowlists cannot detect private material inside permitted files.
- Keep Stable on main and prototypes on experimental. GitLab origin is authoritative and mirrors to GitHub. Publish a tested preview only by updating the pinned revision on main. Never push directly to the mirror. Port individual fixes deliberately.
