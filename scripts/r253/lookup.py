from pathlib import Path
src=Path('scripts/r25c/lookup.py').read_text().replace('scripts/r25c/lookup.', 'scripts/r253/lookup.')
assert 'r253/lookup.mjs' in src and 'r253/lookup.py' in src
exec(src)
