"""Build the static site from tracked web files and verified model weights."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

from prepare_model import digest


def build(destination):
    project = Path(__file__).resolve().parents[1]
    demo = project / 'demo'
    destination = destination.resolve()
    if destination.exists():
        raise SystemExit(f'Choose a new output directory: {destination}')
    destination.parent.mkdir(parents=True, exist_ok=True)
    names = subprocess.check_output(['git', 'ls-files', '-z', '--', 'demo'], cwd=project)
    if not names or b'demo/index.html\0' not in names:
        raise SystemExit('Run this command from a Reel Tool checkout.')
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        output = Path(temp) / 'site'
        for name in names.rstrip(b'\0').decode().split('\0'):
            source = project / name
            if source.is_symlink() or source.resolve() != source:
                raise ValueError(f'Unexpected symlink: {name}')
            target = output / source.relative_to(demo)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
        for name, spec in json.loads((demo / 'model-provenance.json').read_text())['files'].items():
            relative = Path('models/q4') / name
            model = demo / relative
            if not model.is_file() or model.stat().st_size != spec['size'] or digest(model) != spec['sha256']:
                raise SystemExit(f'Missing or invalid {name}. Run scripts/prepare_model.py.')
            shutil.copyfile(model, output / relative)
        shutil.copyfile(project / 'LICENSE', output / 'LICENSE.txt')
        output.rename(destination)
    print(destination)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    build(parser.parse_args().destination)
