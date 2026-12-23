"""Build the static site from tracked web files and verified model weights."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

from prepare_model import digest


def copy_public(project, output):
    """Include only explicitly reviewed application files from this checkout."""
    names = subprocess.check_output(['git', 'ls-files', '-z', '--', 'demo'], cwd=project)
    tracked = set(names.decode().split(chr(0))) - {''}
    allowed = set((project / 'deploy/public-files.txt').read_text().splitlines())
    if tracked != allowed or 'demo/index.html' not in tracked:
        raise ValueError(f'Review the public file list: {sorted(tracked ^ allowed)}')
    extensions = {'.js', '.mjs', '.css', '.html', '.md', '.txt', '.svg', '.wasm', '.otf', '.woff2'}
    assets = {'demo/assets/' + filename for filename in ('ctc_tokenizer.json', 'tokenizer.json', 'mel_filters.bin')}
    assets.update({'demo/model-provenance.json', 'demo/models/q4/manifest.json',
                   'demo/models/person.tflite', 'demo/models/magic.tflite',
                   'demo/vendor/ocr/dict.json', 'demo/vendor/ocr/inference.onnx', 'demo/vendor/ocr/det.ort'})
    for name in sorted(tracked):
        source = project / name
        if source.suffix not in extensions and name not in assets and source.name not in {'LICENSE', 'LICENSE-Lucide', 'LICENSE-PaddleOCR'}:
            raise ValueError(f'Unsupported public file: {name}')
        if source.is_symlink() or source.resolve() != source or not source.is_file():
            raise ValueError(f'Unexpected file or symlink: {name}')
        target = output / source.relative_to(project / 'demo')
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    license_path = project / 'LICENSE'
    if license_path.resolve() != license_path:
        raise ValueError('Unexpected license symlink')
    shutil.copyfile(license_path, output / 'LICENSE.txt')


def build(destination):
    project = Path(__file__).resolve().parents[1]
    demo = project / 'demo'
    destination = destination.resolve()
    if destination.exists():
        raise SystemExit(f'Choose a new output directory: {destination}')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        output = Path(temp) / 'site'
        copy_public(project, output)
        for name, spec in json.loads((demo / 'model-provenance.json').read_text())['files'].items():
            if name not in {part + ext for part in ('align', 'encoder', 'decoder')
                            for ext in ('.onnx', '.onnx.data')}:
                raise ValueError('Unexpected model filename')
            relative = Path('models/q4') / name
            model = demo / relative
            if model.resolve() != model or not model.is_file() or model.stat().st_size != spec['size'] or digest(model) != spec['sha256']:
                raise SystemExit(f'Missing or invalid {name}. Run scripts/prepare_model.py.')
            shutil.copyfile(model, output / relative)
        output.rename(destination)
    print(destination)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    build(parser.parse_args().destination)
