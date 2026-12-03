import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const codePaths = ['src', 'tests', 'scripts', 'server.ts', 'mt5_bridge.py', 'vite.config.ts',
  'index.html', 'package.json', 'package-lock.json', 'tsconfig.json'];
const git = async (...args: string[]) => (await execute('git', args, {
  cwd: process.cwd(), windowsHide: true, timeout: 5000, maxBuffer: 2 * 1024 * 1024,
})).stdout.trim();

export interface CodeUpdateStatus {
  savedAt: string | null;
  committedAt: string | null;
  commit: string | null;
  description: string;
  uncommitted: boolean;
  github: 'Pushed' | 'Not pushed' | 'Unknown';
  checkedAt: string;
}

let cached: { at: number; value: CodeUpdateStatus } | undefined;
let pending: Promise<CodeUpdateStatus> | undefined;

async function inspectCode(): Promise<CodeUpdateStatus> {
  const result: CodeUpdateStatus = { savedAt: null, committedAt: null, commit: null,
    description: 'Code update information unavailable', uncommitted: false,
    github: 'Unknown', checkedAt: new Date().toISOString() };
  try {
    const [head, committedAt, description, changes, files] = await Promise.all([
      git('rev-parse', 'HEAD'), git('log', '-1', '--format=%cI'), git('log', '-1', '--format=%s'),
      git('status', '--porcelain', '--untracked-files=all', '--', ...codePaths),
      git('ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...codePaths),
    ]);
    Object.assign(result, { commit: head.slice(0, 7), committedAt, description, uncommitted: !!changes });
    const times = await Promise.all(files.split('\0').filter(Boolean).map(async file => {
      try { return (await stat(file)).mtimeMs; } catch { return 0; }
    }));
    result.savedAt = new Date(Math.max(Date.parse(committedAt), ...times)).toISOString();
    if (changes) result.github = 'Not pushed';
    else {
      // Query GitHub itself: a stale origin/main reference is not proof of a push.
      const remote = await git('remote', 'get-url', 'origin');
      if (/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i.test(remote)) {
        const branch = await git('symbolic-ref', '--short', 'HEAD');
        const advertised = await git('ls-remote', '--exit-code', 'origin', `refs/heads/${branch}`);
        const remoteHead = advertised.split(/\s/)[0];
        if (head === remoteHead) result.github = 'Pushed';
        else {
          try {
            await git('merge-base', '--is-ancestor', head, remoteHead);
            result.github = 'Pushed';
          } catch (error) {
            result.github = (error as { code?: number }).code === 1 ? 'Not pushed' : 'Unknown';
          }
        }
      }
    }
  } catch { /* Leave unverified information explicitly unknown. */ }
  return result;
}

export async function codeUpdateStatus(): Promise<CodeUpdateStatus> {
  if (cached && Date.now() - cached.at < 30_000) return cached.value;
  if (!pending) pending = inspectCode().then(value => {
    cached = { at: Date.now(), value };
    return value;
  }).finally(() => { pending = undefined; });
  return pending;
}
