"""Offline reporting for existing checks. Python 3.9+. Never executes project commands."""
import hashlib
import json
import statistics
import sys
from pathlib import Path

def need(ok, msg):
    if not ok:
        raise ValueError(msg)

def unique(pairs):
    out = {}
    for k, v in pairs:
        need(k not in out, "Duplicate key " + k)
        out[k] = v
    return out

def read(path):
    item = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)
    need(isinstance(item, dict), f"{path.name} requires an object")
    return item

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def string(value):
    return isinstance(value, str) and bool(value.strip())

def grade(folder):
    task_file = folder / 'task.json'
    task = read(task_file)
    key = digest(task_file)
    for k in ('project','id','group','method','goal','base'):
        need(string(task.get(k)), 'task.'+k)
    checks = task.get('checks')
    need(isinstance(checks,dict) and checks and all(string(k) and string(v) for k,v in checks.items()), 'checks')
    inbox = task['project'] == 'Veynrel' and task['group'] == 'inbox-preview'
    if inbox:
        from proposal_audit import REQUIREMENT, audit_passed
        need(checks.get('AUDIT') == REQUIREMENT, 'Expected current AUDIT with CLOSE. Keep historical runs with their original grader.')
    limit = task.get('retry_limit')
    need(type(limit) is int and limit >= 0, 'retry_limit')
    result = {k:task[k] for k in ('project','id','group','method')}
    result.update(task_sha256=key)
    def evidence(name):
        need(string(name), "Evidence filename")
        p = (folder/name).resolve()
        need(not Path(name).is_absolute() and folder.resolve() in p.parents and p.is_file()
             and p.stat().st_size>0, "Missing or invalid evidence "+name)
        return digest(p)
    def check_run(name):
        record = read(folder/name)
        need(record.get("task_sha256")==key, 'Changed task or wrong digest in '+name)
        need(string(record.get("revision")), name+" revision")
        rows = record.get('results')
        need(isinstance(rows,dict) and checks.keys()==rows.keys(), name+' check IDs differ')
        states = {}
        for case,row in rows.items():
            need(isinstance(row,dict) and row.get("status") in ('PASS','FAIL','BLOCKED','NOT_RUN'), name+' '+case)
            states[case] = row["status"]
            need(evidence(row.get("evidence"))==row.get("sha256"), name+' evidence changed '+case)
            if inbox and case == 'AUDIT' and row['status'] == 'PASS':
                audit = read(folder / row['evidence']).get('audit')
                need(audit_passed(audit), name+' invalid AUDIT evidence (including CLOSE and restoration)')
        return record, states
    before, old = check_run('before.json')
    need(before['revision']==task['base'], 'Wrong baseline')
    after, new = check_run('after.json')
    for field in ('retries','returns','active_minutes'):
        val = after.get(field)
        need((val is None and field!='retries') or (type(val) is int and val>=0),field)
        result[field] = val
    result.update(revision=after['revision'],after_sha256=digest(folder/'after.json'),
                  fixed=[k for k in checks if old[k]=='FAIL' and new[k]=='PASS'],
                  regressions=[k for k in checks if old[k]=='PASS' and new[k]=='FAIL'],
                  failed=[k for k in checks if new[k]=='FAIL'],
                  missing=[k for k in checks if {old[k],new[k]} & {'BLOCKED','NOT_RUN'}])
    status = 'REVIEW'
    if result['failed'] or result['retries']>limit:
        status = 'NO_GO'
    elif result['missing']:
        status = 'BLOCKED'
    elif (folder/'review.json').exists():
        rev = read(folder/'review.json')
        need(rev.get('after_sha256')==result['after_sha256'], "Stale review")
        need(string(rev.get('reviewer')) and rev.get('mode') in ('human','separate_session','isolated_ci'), 'reviewer or mode')
        need(evidence(rev.get('evidence'))==rev.get('sha256'), 'Review evidence changed')
        status = rev.get('decision')
        need(status in ('PASS','NO_GO','BLOCKED'), 'Review decision')
    result.update(status=status,over_limit=result['retries']>limit)
    return result

def summarize(folders):
    groups, seen = {}, set()
    for folder in folders:
        r = grade(folder)
        key = (r['project'],r['id'],r['method'])
        need(key not in seen,'Duplicate observation '+str(key))
        seen.add(key)
        groups.setdefault((r['project'],r['group'],r['method']),[]).append(r)
    out = []
    for (project,group,method),rows in groups.items():
        rec = dict(project=project,group=group,method=method,n=len(rows))
        for status in ('PASS','REVIEW','NO_GO','BLOCKED'):
            rec[status] = sum(r['status']==status for r in rows)
        rec['passed_without_retry'] = sum(r['status']=='PASS' and r['retries']==0 for r in rows)
        rec['passed_without_retry_rate'] = rec['passed_without_retry'] / rec['n']
        rec['regressions'] = sum(len(r['regressions']) for r in rows)
        for k in ('active_minutes','returns','retries'):
            values=[r[k] for r in rows if r[k] is not None]
            rec[k]={'n':len(values),'median':statistics.median(values) if values else None}
        out.append(rec)
    return out

def main(args):
    if len(args)==2 and args[0]=='grade':
        r=grade(Path(args[1]))
        print(json.dumps(r,ensure_ascii=False,indent=2))
        return {'PASS':0,'NO_GO':1,'BLOCKED':2,'REVIEW':3}[r['status']]
    if len(args)>1 and args[0]=='summary':
        print(json.dumps(summarize(list(map(Path,args[1:]))),ensure_ascii=False,indent=2))
        return 0
    raise ValueError("grade RUN | summary RUN [RUN ...]")

if __name__=='__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except (ValueError,TypeError,OSError,RuntimeError) as err:
        print(json.dumps({'status':'BLOCKED','error':str(err)},ensure_ascii=False))
        sys.exit(2)
