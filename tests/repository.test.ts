import { symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { scanRepository } from '../src/fs/repository.js';
import { cleanup, fixture } from './helpers.js';

afterAll(cleanup);

describe('scanRepository', () => {
  it('lists files with forward slashes and skips dependency folders', async () => {
    const root = await fixture({ 'a/b.txt': 'x', 'node_modules/p/i.js': 'x', '.git/HEAD': 'x' });
    const repo = await scanRepository(root);
    expect(repo.files).toEqual(['a/b.txt']);
    expect(repo.truncated).toBe(false);
  });

  it('never follows or reads symlinks', async () => {
    const outside = await fixture({ 'secret.txt': 'TOPSECRET' });
    const root = await fixture({ 'ok.txt': 'ok' });
    await symlink(path.join(outside, 'secret.txt'), path.join(root, 'README.md'));
    await symlink(outside, path.join(root, 'linkdir'));
    const repo = await scanRepository(root);
    expect(repo.files).toEqual(['ok.txt']);
    expect(await repo.read('README.md')).toBeUndefined();
    expect(await repo.read('linkdir/secret.txt')).toBeUndefined();
  });

  it('refuses to read paths outside the root', async () => {
    const root = await fixture({ 'ok.txt': 'ok' });
    const repo = await scanRepository(root);
    expect(await repo.read('../../etc/passwd')).toBeUndefined();
    expect(await repo.read('/etc/passwd')).toBeUndefined();
  });

  it('caps the size of a read and the number of files', async () => {
    const root = await fixture({ 'big.txt': 'a', 'b.txt': 'b', 'c.txt': 'c' });
    await writeFile(path.join(root, 'big.txt'), 'a'.repeat(2_000_000));
    const repo = await scanRepository(root);
    expect((await repo.read('big.txt'))?.length).toBe(512 * 1024);
    const limited = await scanRepository(root, { maxFiles: 2 });
    expect(limited.files).toHaveLength(2);
    expect(limited.truncated).toBe(true);
  });
});
