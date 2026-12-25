"""Proposal mutations only. Organization and Recall have separate suites."""
import re

REQUIRED = ('B', 'D', 'E', 'F', 'H', 'CLOSE')
COMMAND = 'npm run audit:proposals'
REQUIREMENT = (f"{COMMAND} kills exactly {','.join(REQUIRED)} once each by assertion "
               "and reports a single final success after every restored test passes.")
_KILL = re.compile(r'([A-Z][A-Z0-9_-]*): KILLED(?: — .+)?')
_SUFFIX = ' Stage 11 mutations killed; every restored test passed.'


def collect_audit(command, log):
    """Keep the original fields and distinguish complete lines from prefixes."""
    audit = dict(command, killed=[], restored=[])
    for line in log.splitlines():
        if audit['restored'] and line.strip():
            audit['invalid_record'] = True
        match = _KILL.fullmatch(line)
        if match:
            audit['killed'].append(match.group(1))
        elif 'mutations killed;' in line:
            audit['restored'].append(line)
        elif ': KILLED' in line or 'SURVIVED' in line:
            audit['invalid_record'] = True
    return audit


def audit_passed(audit):
    if not isinstance(audit, dict) or audit.get('command') != COMMAND:
        return False
    code = audit.get('exit')
    if type(code) is not int or code != 0 or 'reason' in audit or 'invalid_record' in audit:
        return False
    ids = audit.get('killed')
    if not isinstance(ids, list) or not all(isinstance(s, str) for s in ids):
        return False
    n = len(REQUIRED)
    return (len(ids) == n and set(ids) == set(REQUIRED)
            and audit.get('restored') == [f'{n}/{n}' + _SUFFIX])
