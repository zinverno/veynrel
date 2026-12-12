"""Reproduce the exact local review ZIP and verify it against pinned desktop evidence."""
import argparse, hashlib, io, json, zipfile
from pathlib import Path

LAB=Path(__file__).resolve().parent
proof=LAB/'runs/R22/candidate'
root=LAB.parents[1]
def sha(data):
    return hashlib.sha256(data).hexdigest()

def validate(condition, message):
    if not condition:
        raise ValueError(message)

def assemble():
    receipt=json.loads((proof/'installer.json').read_bytes())
    validate(receipt['release'] is False,'review build only')
    validate(sha((root/'package-lock.json').read_bytes())==receipt['lock'],'lockfile mismatch')
    for scenario in ['fresh2','minimal','upgrade-redesign','upgrade-stable']:
        run=json.loads((proof/(scenario+'.json')).read_bytes())
        isolation=run['control']
        validate(run['passed'] and not run['exceptions'] and isolation['exitCode']==0 and
                 isolation['processGroupClean'] and isolation['cdpClosed'],scenario+' native failure')
        validate(receipt['assets']==run['artifacts'],scenario+' artifact mismatch')
        if 'upgrade' in run:
            u=run['upgrade']
            validate(u['prior']==u['rollback'] and u['before']==u['after'] and run['providerRequests']==0,'upgrade drift')
    for scenario in ['semantic-floating-radial','resume-batch-full','semantic-floating-recall-safety']:
        run=json.loads((proof/(scenario+'.json')).read_bytes())
        isolation=run['control']
        validate(run['status']=='PASS' and not run['exceptions'] and not run['externalRequests']
                 and isolation['exitCode']==0 and isolation['processGroupClean']
                 and isolation['cdpClosed'],scenario+' native failure')
        validate(receipt['assets']==run['artifacts'],scenario+' artifact mismatch')
        if scenario=='resume-batch-full':
            validate(run['restart']['processRestart'] and run['schedules']['preserved'],'batch recovery')
        else:
            validate(run['fixtureRequests']==0,'unexpected network traffic')
    data=io.BytesIO()
    with zipfile.ZipFile(data,'w') as archive:
        for name in ['main.js','manifest.json','styles.css']:
            payload=(root/name).read_bytes()
            validate(sha(payload)==receipt['assets'][name],name+' differs from native checks')
            entry=zipfile.ZipInfo('ai-knowledge-hub/'+name,(2026,12,12,0,0,0))
            entry.compress_type=zipfile.ZIP_DEFLATED
            entry.external_attr=0o100644<<16
            archive.writestr(entry,payload)
    validate(sha(data.getvalue())==receipt['sha256'],'archive differs, check Python and zlib versions')
    return data.getvalue()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--write',type=Path)
    parser.add_argument('--check',type=Path)
    args=parser.parse_args()
    content=assemble()
    if args.check:
        validate(args.check.read_bytes()==content,'ZIP mismatch')
    if args.write:
        with args.write.open('xb') as f:
            f.write(content)
    print(sha(content))
