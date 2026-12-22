"""Save only this session's source/research work; preserve locks and private runtime data."""
import hashlib
import json
import subprocess
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

root = Path(__file__).resolve().parent.parent
def git(*args):
    return subprocess.check_output(['git', *args], cwd=root)

head = git('rev-parse', 'HEAD').decode().strip()
status = git('status', '--porcelain=v1', '-z').decode('utf-8')
entries = status.split('\0')
tracked = []
new = []
for line in entries:
    if not line:
        continue
    flag, name = line[:2], line[3:]
    if flag == '??':
        if name.startswith('reports/') and not name.endswith('/') or name == 'tests/goldZoneEngulfing.test.ts':
            new.append(name)
    else:
        tracked.append((flag, name))

selected = sorted(set(name for flag, name in tracked) | set(new))
assert all(not p.startswith(('.code-lock/', '.dashboard-auth/', 'data/', 'backups/', '.git/'))
           and not Path(p).name.startswith('.env') for p in selected)
logs = [name for name in ['reports/zone-engulfing-tests-2026-12-23.log',
                         'reports/zone-engulfing-bridge-tests-2026-12-23.log'] if (root/name).exists()]
stamp = datetime.now(timezone(timedelta(hours=5, minutes=45))).strftime('%Y%m%d-%H%M%S')
destination = root/'backups'/f'saved-trading-work-{stamp}'
destination.mkdir(parents=True, exist_ok=False)
patch = git('diff', '--binary', 'HEAD', '--', *[name for flag,name in tracked])
(destination/'changes.patch').write_bytes(patch)
files = {}
deleted = []
with zipfile.ZipFile(destination/'workspace-changes.zip', 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for name in selected + logs:
        target = root/name
        if target.is_file():
            content = target.read_bytes()
            archive_name = 'files/'+name
        else:
            assert any(name == item and 'D' in flag for flag,item in tracked), name
            content = git('show', f'HEAD:{name}')
            archive_name = 'removed-from-workspace/'+name
            deleted.append(name)
        archive.writestr(archive_name, content)
        files[archive_name] = dict(bytes=len(content), sha256=hashlib.sha256(content).hexdigest())
    archive.writestr('changes.patch', patch)
    files['changes.patch'] = dict(bytes=len(patch), sha256=hashlib.sha256(patch).hexdigest())
    manifest = dict(createdNepal=stamp, baseCommit=head, commitPending=True,
        trackedChanges=[dict(status=flag,path=name) for flag,name in tracked],
        untrackedSessionFiles=sorted(new), backupOnlyLogs=logs, deletedFromWorkspace=sorted(deleted), files=files,
        excluded='Private runtime/account files, credentials, environment files and unrelated older backups.',
        restore='files/ contains saved current files. deletedFromWorkspace must remain absent. removed-from-workspace/ contains historical HEAD versions for reference only. changes.patch applies tracked changes to baseCommit; copy new files separately.')
    serialized = json.dumps(manifest, indent=2).encode()
    archive.writestr('manifest.json', serialized)
(destination/'manifest.json').write_bytes(serialized)
with zipfile.ZipFile(destination/'workspace-changes.zip') as archive:
    assert archive.testzip() is None
    for name, record in files.items():
        content = archive.read(name)
        assert len(content) == record['bytes'] and hashlib.sha256(content).hexdigest() == record['sha256'], name
zip_path = destination/'workspace-changes.zip'
zip_digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
(destination/'workspace-changes.zip.sha256').write_text(zip_digest+'  workspace-changes.zip\n',encoding='utf-8')
print(json.dumps(dict(backup=str(destination), zipBytes=zip_path.stat().st_size, verified=True,
    currentFiles=sum(p.startswith('files/') for p in files), recordedDeletions=len(deleted),
    baseCommit=head, zipSHA256=zip_digest, commitPending=True), indent=2))
