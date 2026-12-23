"""Publish Stable with a pinned, independently reviewed Experimental snapshot."""
import argparse
from pathlib import Path
import re
import subprocess
import tempfile

from build_site import build, copy_public


PROJECT = Path(__file__).resolve().parents[1]


def pages(destination):
    revision = (PROJECT / 'deploy/experimental.rev').read_text().strip()
    if not re.fullmatch('[0-9a-f]{40}', revision):
        raise ValueError('Pin a full Experimental commit ID.')
    destination = destination.resolve()
    if destination.exists():
        raise SystemExit(f'Choose a new output directory: {destination}')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        preview = Path(temp) / 'preview'
        site = Path(temp) / 'site'
        git = ['git', '-C', str(PROJECT), 'worktree']
        subprocess.run([*git, 'add', '--detach', str(preview), revision], check=True)
        try:
            # Use only the builder from main. Do not execute preview scripts.
            for name in ('model-provenance.json', 'models/q4/manifest.json'):
                if (PROJECT / 'demo' / name).read_bytes() != (preview / 'demo' / name).read_bytes():
                    raise ValueError('These revisions cannot share the same speech model.')
            build(site)
            copy_public(preview, site / 'experimental')
        finally:
            subprocess.run([*git, 'remove', str(preview)], check=True)

        index = site / 'index.html'
        html = index.read_text()
        footer = '  </footer>'
        if html.count(footer) != 1:
            raise ValueError('Check the Stable footer before publishing.')
        index.write_text(html.replace(footer, '    <a href="./experimental/">Experimental</a>\n' + footer))
        index = site / 'experimental/index.html'
        index.write_text(index.read_text().replace('/tree/experimental"', f'/tree/{revision}"'))
        site.rename(destination)
    print(f'{destination} with Experimental {revision}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    pages(parser.parse_args().destination)
