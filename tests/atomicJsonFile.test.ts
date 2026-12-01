import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { writeAtomicJsonFile } from '../src/server/atomicJsonFile';

test('scans see complete JSON during large saves and concurrent writers', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dashboard-atomic-json-'));
  try {
    const file = path.join(directory, 'data', 'journal.json');
    const payload = 'chart snapshot '.repeat(200_000);
    await writeAtomicJsonFile(file, { version: 0, payload });
    let writing = true;
    let reads = 0;
    const reader = (async () => {
      while (writing) {
        const snapshot = JSON.parse(await readFile(file, 'utf8'));
        assert.ok(Number.isInteger(snapshot.version));
        assert.equal(snapshot.payload, payload);
        reads++;
        // Scans release the file between polls, as the live one-second timer does.
        await delay(5);
      }
    })();
    // Attach a rejection handler immediately while the writers are running.
    const checkedReader = reader.then(() => undefined, error => error);
    try {
      for (let batch = 0; batch < 4; batch++) {
        await Promise.all(Array.from({ length: 3 }, (_, index) =>
          writeAtomicJsonFile(file, { version: batch * 3 + index + 1, payload })));
      }
    } finally {
      writing = false;
      const readerError = await checkedReader;
      if (readerError) throw readerError;
    }
    assert.ok(reads > 1, 'read repeatedly while writes were in progress');
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(saved.version, 12, 'the last requested save remains the newest');
    assert.deepEqual(await readdir(path.dirname(file)), ['journal.json']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a failed serialization preserves the saved journal', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dashboard-atomic-json-'));
  try {
    const file = path.join(directory, 'journal.json');
    await writeAtomicJsonFile(file, { trades: [{ id: 'existing-trade' }] });
    const before = await readFile(file, 'utf8');
    await assert.rejects(writeAtomicJsonFile(file, { unsupported: 1n }), TypeError);
    assert.equal(await readFile(file, 'utf8'), before);
    assert.deepEqual(await readdir(directory), ['journal.json']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
