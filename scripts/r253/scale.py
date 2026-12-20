"""One stock note per arm, command to first answer affordance. A declared input count is not an ingestion count."""
from pathlib import Path
import os,subprocess
b=Path(os.environ['BASE'])
root=b/'assets/LARGE/vault'
root.mkdir(parents=True)
for arm in ['candidate','obsidian-spaced-repetition','flashcard-studio','decks']:
    if arm=='decks':
        text='#decks/lakes\n\n'+'\n\n'.join(f'## Station {i}?\n\nMarker {i}' for i in range(1000))+'\n'
    else:
        text='#flashcards/lakes\n\n## Flashcards\n'+'\n'.join(f'Station {i}?::Marker {i}' for i in range(1000))+'\n'
    (root/'Pine.md').write_text(text)
    subprocess.run(['python3','-B','scripts/r253/desktop.py','scale','LARGE','scale',arm],check=True)
