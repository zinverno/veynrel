"""Use the existing host, loopback and original UX assertions with click instrumentation."""
from pathlib import Path
src=Path('scripts/r252/native.py').read_text()
assert "'r252/'+('ux'" in src
src=src.replace("'r252/'+('ux'", "'r254/'+('ux'").replace("scripts/r252/native.py","scripts/r254/ux.py")
exec(compile(src,'scripts/r252/native.py','exec'))
