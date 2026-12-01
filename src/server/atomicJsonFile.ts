import { randomUUID } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const pendingWrites = new Map<string, Promise<void>>();

// Readers keep seeing the previous complete document until the new one is ready.
export async function writeAtomicJsonFile(file: string, value: unknown): Promise<void> {
  const content = `${JSON.stringify(value, null, 2)}\n`;
  const previous = pendingWrites.get(file) ?? Promise.resolve();
  const pending = previous.catch(() => undefined).then(() => replaceJsonFile(file, content));
  pendingWrites.set(file, pending);
  try {
    await pending;
  } finally {
    if (pendingWrites.get(file) === pending) pendingWrites.delete(file);
  }
}

async function replaceJsonFile(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  // Use a separate temporary file for every write, including overlapping saves.
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
    // Windows can briefly deny replacement while a scan has the file open.
    // Keep the complete old file available and retry; never truncate it.
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(temporary, file);
        break;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (attempt >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '')) throw error;
        await delay(Math.min(10 * (attempt + 1), 100));
      }
    }
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}
