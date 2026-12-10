"""Install the pinned Nano WASM model in the local Reel Tool checkout."""
import hashlib
import json
from pathlib import Path
import tempfile
from urllib.request import urlopen


def digest(path):
    with path.open('rb') as stream:
        checksum = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            checksum.update(block)
        return checksum.hexdigest()


def prepare():
    demo = Path(__file__).resolve().parents[1] / 'demo'
    model = json.loads((demo / 'model-provenance.json').read_text())
    url = f"https://huggingface.co/{model['model']}/resolve/{model['revision']}/"
    directory = demo / 'models/q4'
    directory.mkdir(parents=True, exist_ok=True)
    for name, spec in model['files'].items():
        target = directory / name
        if target.is_file() and target.stat().st_size == spec['size'] and digest(target) == spec['sha256']:
            print(f'Verified {name}', flush=True)
            continue
        print(f'Downloading {name} ({spec["size"]:,} bytes)', flush=True)
        with tempfile.TemporaryDirectory(dir=directory, prefix='.prepare-') as scratch:
            staged = Path(scratch) / name
            with urlopen(url + name, timeout=120) as source, staged.open('wb') as out:
                for block in iter(lambda: source.read(1024 * 1024), b''):
                    out.write(block)
            if staged.stat().st_size != spec['size'] or digest(staged) != spec['sha256']:
                raise ValueError(f'Integrity check failed for {name}. Run setup again.')
            staged.replace(target)
    print('Model ready.')


if __name__ == '__main__':
    prepare()
