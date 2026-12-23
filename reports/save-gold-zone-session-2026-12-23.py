"""Read-only capture of current work, including new display source and generated build."""
import hashlib
import json
import subprocess
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

root=Path(__file__).resolve().parent.parent

def git(*args):
    return subprocess.check_output(['git',*args],cwd=root)

def names(*args):
    return [s for s in git(*args).decode('utf-8').split('\0') if s]

head=git('rev-parse','HEAD').decode().strip()
changed=names('diff','--name-only','-z','HEAD')
new=names('ls-files','--others','--exclude-standard','-z','--','src','tests','reports','docs')
selected=sorted(set(changed+new))
assert selected
for name in selected:
    assert not name.startswith(('.git/','.code-lock/','.dashboard-auth/','data/','backups/'))
    assert not Path(name).name.startswith('.env')
    assert (root/name).resolve().is_relative_to(root)
logs=[name for name in [
    'reports/zone-entry-revision-tests-2026-12-23.log',
    'reports/zone-entry-revision-focused-tests-2026-12-23.log',
    'reports/zone-entry-revision-broker-tests-2026-12-23.log',
    'reports/gold-zone-current-rules-backtest-2026-12-23-run.log',
    'reports/gold-zone-display-tests-2026-12-23.log'] if (root/name).is_file()]
build=sorted(p.relative_to(root).as_posix() for p in (root/'dist').rglob('*')
             if p.is_file() and p.resolve().is_relative_to(root/'dist'))
stamp=datetime.now(timezone(timedelta(hours=5,minutes=45))).strftime('%Y%m%d-%H%M%S')
destination=root/'backups'/('saved-gold-zone-session-'+stamp)
destination.mkdir(parents=True,exist_ok=False)
patch=git('diff','--binary','HEAD','--',*changed)
(destination/'changes.patch').write_bytes(patch)
(destination/'commit-paths.json').write_text(json.dumps(selected,indent=2),encoding='utf-8')
records={}
removed=[]
with zipfile.ZipFile(destination/'workspace-changes.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for name in selected+logs+build:
        target=root/name
        if target.is_file():
            content=target.read_bytes()
            entry='files/'+name
        else:
            content=git('show','HEAD:'+name)
            entry='removed-from-workspace/'+name
            removed.append(name)
        z.writestr(entry,content)
        records[entry]={'bytes':len(content),'sha256':hashlib.sha256(content).hexdigest()}
    z.writestr('changes.patch',patch)
    records['changes.patch']={'bytes':len(patch),'sha256':hashlib.sha256(patch).hexdigest()}
    manifest={'createdNepal':stamp,'baseCommit':head,'gitCommitPending':True,
              'pendingReason':'gold, forex and shared require local unlock before normal pre-commit authorization',
              'changedTrackedFiles':changed,'newSessionFiles':new,'commitPaths':selected,
              'backupOnlyLogs':logs,'buildFiles':build,'removedFiles':removed,'files':records,
              'restore':'Apply changes.patch to baseCommit; copy saved new files from files/. Build and logs are optional. Removed files must remain absent.',
              'excluded':'Private runtime/account/credential files, environment files, lock secrets and unrelated old backups.'}
    serialized=json.dumps(manifest,indent=2).encode()
    z.writestr('manifest.json',serialized)
(destination/'manifest.json').write_bytes(serialized)
with zipfile.ZipFile(destination/'workspace-changes.zip') as z:
    assert z.testzip() is None
    for name,meta in records.items():
        data=z.read(name)
        assert len(data)==meta['bytes'] and hashlib.sha256(data).hexdigest()==meta['sha256'],name
    assert json.loads(z.read('manifest.json'))==manifest
# Detect source changes during the save rather than claiming a stale snapshot.
for name in selected:
    if (root/name).is_file():
        assert hashlib.sha256((root/name).read_bytes()).hexdigest()==records['files/'+name]['sha256'],name
zip_path=destination/'workspace-changes.zip'
digest=hashlib.sha256(zip_path.read_bytes()).hexdigest()
(destination/'workspace-changes.zip.sha256').write_text(digest+'  workspace-changes.zip\n',encoding='utf-8')
print(json.dumps({'backup':str(destination),'verified':True,'sessionFiles':len(selected),
                  'verificationLogs':len(logs),'buildFiles':len(build),'zipBytes':zip_path.stat().st_size,
                  'baseCommit':head,'zipSHA256':digest,'gitCommitPending':True},indent=2))
