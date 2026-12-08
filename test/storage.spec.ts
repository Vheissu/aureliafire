import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, getApps } from 'firebase/app';
import { createFixture } from '@aurelia/testing';
import { tasksSettled } from '@aurelia/runtime';
import * as storageMock from './mocks/storage';

vi.mock('firebase/storage', () => import('./mocks/storage'));

import { FirebaseConfiguration } from '../src/core/configuration';
import { storageUrl } from '../src/storage/storage-decorator';
import { IStorageService } from '../src/storage/interfaces';

const options = { apiKey: 'fake-key', projectId: 'demo-test', appId: '1:2:web:3' };
const config = () => FirebaseConfiguration.configure(options);
/** Flush pending SDK promise resolutions (microtasks + tasks). */
const flush = async () => { await tasksSettled(); await new Promise(r => setTimeout(r, 0)); await tasksSettled(); };

beforeEach(() => {
  storageMock.__reset();
});

afterEach(async () => {
  for (const app of getApps()) {
    await deleteApp(app);
  }
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('StorageService', () => {
  it('getDownloadURL resolves through the SDK', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IStorageService);
    await expect(service.getDownloadURL('avatars/alice.png')).resolves.toBe('https://files.test/avatars/alice.png');
    expect(storageMock.getDownloadURL).toHaveBeenCalledWith(expect.objectContaining({ path: 'avatars/alice.png' }));
    await stop(true);
  });

  it('upload tracks progress and resolves the download URL', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IStorageService);
    const task = service.upload('uploads/report.pdf', new Uint8Array([1, 2, 3]));
    const mock = storageMock.__lastUpload();
    expect(task.state).toBe('idle');
    expect(task.progress).toBe(0);

    storageMock.__emitProgress(mock, 50, 100);
    expect(task.bytesTransferred).toBe(50);
    expect(task.totalBytes).toBe(100);
    expect(task.progress).toBe(50);
    expect(task.state).toBe('running');

    task.pause();
    expect(mock.pause).toHaveBeenCalled();
    task.resume();
    expect(mock.resume).toHaveBeenCalled();

    storageMock.__emitUploadComplete(mock);
    await expect(task.promise).resolves.toBe('https://files.test/uploads/report.pdf');
    expect(task.downloadURL).toBe('https://files.test/uploads/report.pdf');
    await stop(true);
  });

  it('upload surfaces errors and rejects the promise', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IStorageService);
    const task = service.upload('uploads/x.bin', new Uint8Array());
    const mock = storageMock.__lastUpload();

    task.cancel();
    expect(mock.cancel).toHaveBeenCalled();

    const err = new Error('cancelled');
    storageMock.__emitUploadError(mock, err);
    await expect(task.promise).rejects.toBe(err);
    expect(task.error).toBe(err);
    expect(task.state).toBe('error');
    await stop(true);
  });

  it('delete and listAll delegate to the SDK', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IStorageService);

    await service.delete('old/file.txt');
    expect(storageMock.deleteObject).toHaveBeenCalledWith(expect.objectContaining({ path: 'old/file.txt' }));

    const listing = await service.listAll('folder');
    expect(storageMock.listAll).toHaveBeenCalledWith(expect.objectContaining({ path: 'folder' }));
    expect(listing.items.map(i => (i as unknown as { path: string }).path)).toEqual(['folder/file-1.txt', 'folder/file-2.txt']);
    await stop(true);
  });
});

describe('@storageUrl decorator', () => {
  it('binds a static path to a download URL', async () => {
    class Vm {
      @storageUrl('avatars/alice.png') public url: string | null = null;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    await flush();
    expect(component.url).toBe('https://files.test/avatars/alice.png');
    await stop(true);
  });

  it('follows a reactive path', async () => {
    class Vm {
      public uid = 'alice';
      @storageUrl((vm: Vm) => vm.uid ? `avatars/${vm.uid}.png` : null)
      public url: string | null = null;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    await flush();
    expect(component.url).toBe('https://files.test/avatars/alice.png');

    component.uid = 'bob';
    await flush();
    expect(component.url).toBe('https://files.test/avatars/bob.png');
    await stop(true);
  });

  it('ignores stale out-of-order resolutions', async () => {
    const pending = new Map<string, ReturnType<typeof deferred<string>>>();
    storageMock.getDownloadURL.mockImplementation((ref: storageMock.MockStorageRef) => {
      let d = pending.get(ref.path);
      if (d == null) {
        d = deferred<string>();
        pending.set(ref.path, d);
      }
      return d.promise;
    });

    class Vm {
      public uid = 'alice';
      @storageUrl((vm: Vm) => `avatars/${vm.uid}.png`)
      public url: string | null = null;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;

    component.uid = 'bob';
    await flush();

    // resolve the NEW request first, then the stale one
    pending.get('avatars/bob.png')!.resolve('https://files.test/bob.png');
    await flush();
    pending.get('avatars/alice.png')!.resolve('https://files.test/alice.png');
    await flush();

    expect(component.url).toBe('https://files.test/bob.png');
    await stop(true);
  });

  it('applies fallback on empty path and on error', async () => {
    class Vm {
      public uid: string | null = null;
      public failed: Error | null = null;
      @storageUrl((vm: Vm) => vm.uid ? `avatars/${vm.uid}.png` : null, {
        fallback: 'https://cdn.test/placeholder.png',
        errorProperty: 'failed',
      })
      public url: string | null = null;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    await flush();
    expect(component.url).toBe('https://cdn.test/placeholder.png');

    storageMock.getDownloadURL.mockRejectedValueOnce(new Error('gone'));
    component.uid = 'alice';
    await flush();
    expect(component.url).toBe('https://cdn.test/placeholder.png');
    expect(component.failed).toBeInstanceOf(Error);
    await stop(true);
  });
});

describe('.storage binding command', () => {
  it('binds an img src to the resolved URL', async () => {
    const { appHost, started, stop } = createFixture(
      '<img src.storage="\'avatars/pic.png\'">', class {}, [config()],
    );
    await started;
    await flush();
    expect((appHost.querySelector('img') as HTMLImageElement).src).toBe('https://files.test/avatars/pic.png');
    await stop(true);
  });

  it('re-resolves when the path expression changes', async () => {
    const { appHost, component, started, stop } = createFixture(
      '<img src.storage="`avatars/${uid}.png`">',
      class { public uid = 'one'; },
      [config()],
    );
    await started;
    await flush();
    const img = appHost.querySelector('img') as HTMLImageElement;
    expect(img.src).toBe('https://files.test/avatars/one.png');

    component.uid = 'two';
    await flush();
    expect(img.src).toBe('https://files.test/avatars/two.png');
    await stop(true);
  });

  it('ignores stale async resolutions', async () => {
    const pending = new Map<string, ReturnType<typeof deferred<string>>>();
    storageMock.getDownloadURL.mockImplementation((ref: storageMock.MockStorageRef) => {
      let d = pending.get(ref.path);
      if (d == null) {
        d = deferred<string>();
        pending.set(ref.path, d);
      }
      return d.promise;
    });

    const { appHost, component, started, stop } = createFixture(
      '<img src.storage="`avatars/${uid}.png`">',
      class { public uid = 'first'; },
      [config()],
    );
    await started;
    component.uid = 'second';
    await flush();

    pending.get('avatars/second.png')!.resolve('https://files.test/second.png');
    await flush();
    pending.get('avatars/first.png')!.resolve('https://files.test/first.png');
    await flush();

    expect((appHost.querySelector('img') as HTMLImageElement).src).toBe('https://files.test/second.png');
    await stop(true);
  });

  it('clears the target when the path becomes empty', async () => {
    const { appHost, component, started, stop } = createFixture(
      '<img src.storage="path">',
      class { public path = 'avatars/x.png'; },
      [config()],
    );
    await started;
    await flush();
    const img = appHost.querySelector('img') as HTMLImageElement;
    expect(img.src).toBe('https://files.test/avatars/x.png');

    component.path = '';
    await flush();
    expect(img.src).not.toContain('files.test/avatars');
    await stop(true);
  });
});
