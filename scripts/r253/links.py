"""Sensitivity arm only. Keep the primary adversarial source-name collisions intact."""
from pathlib import Path
import os,shutil
b=Path(os.environ['BASE'])/'assets'
root=b/'ORGREF/vault'
shutil.copytree(b/'ORG/vault',root)
for p in (root/'Links').glob('*.md'):p.rename(p.with_name('See '+p.name))
assert len(list(root.rglob('*.md')))==44
