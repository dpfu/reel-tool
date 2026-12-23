"""Release checks with a temporary synthetic checkout and no real recordings."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from build_site import copy_public


class PublicFilesTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.output = self.root / 'output'
        self.demo = self.root / 'demo'
        self.demo.mkdir()
        (self.root / 'deploy').mkdir()
        self.listing = self.root / 'deploy/public-files.txt'
        self.listing.write_text('demo/index.html\n')
        (self.root / 'LICENSE').write_text('Synthetic')
        (self.demo / 'index.html').write_text('Synthetic')
        self.git('init', '-q')
        self.git('add', 'demo/index.html')

    def git(self, *args):
        subprocess.run(['git', *args], cwd=self.root, check=True)

    def test_only_reviewed_files(self):
        (self.demo / 'extra.js').write_text('Synthetic')
        copy_public(self.root, self.output)
        self.assertEqual({p.name for p in self.output.iterdir()}, {'index.html', 'LICENSE.txt'})
        self.git('add', 'demo/extra.js')
        with self.assertRaisesRegex(ValueError, 'public file list'):
            copy_public(self.root, self.output)

    def test_media_and_exports_rejected_even_if_listed(self):
        for name in ('sample.mp4', 'frame.jpg', 'result.json', 'annotations.eaf'):
            with self.subTest(name=name):
                (self.demo / name).write_text('Synthetic')
                self.git('add', 'demo/' + name)
                self.listing.write_text('demo/index.html\ndemo/' + name + '\n')
                with self.assertRaisesRegex(ValueError, 'Unsupported'):
                    copy_public(self.root, self.output)
                self.git('rm', '--cached', '-q', 'demo/' + name)

    def test_no_symlinks(self):
        index = self.demo / 'index.html'
        index.unlink()
        index.symlink_to(self.root / 'LICENSE')
        with self.assertRaisesRegex(ValueError, 'symlink'):
            copy_public(self.root, self.output)


if __name__ == '__main__':
    unittest.main()
