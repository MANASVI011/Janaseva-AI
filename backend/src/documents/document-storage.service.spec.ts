import { BadRequestException } from '@nestjs/common';
import { del, get } from '@vercel/blob';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentStorageService } from './document-storage.service.js';

vi.mock('@vercel/blob', () => ({
  del: vi.fn(),
  get: vi.fn(),
}));

describe('DocumentStorageService', () => {
  let directory: string;

  afterEach(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  async function createStorage(provider: 'local' | 'vercel_blob' = 'local') {
    directory = await mkdtemp(join(tmpdir(), 'janaseva-documents-'));
    return new DocumentStorageService({
      get: (key: string) =>
        key === 'DOCUMENT_STORAGE_PROVIDER' ? provider : directory,
    } as never);
  }

  it('accepts supported document signatures and rejects extensions that disagree', async () => {
    const storage = await createStorage();
    expect(
      storage.validateFile({
        originalname: 'sample.pdf',
        mimetype: 'application/pdf',
        size: 5,
        buffer: Buffer.from('%PDF-'),
      }),
    ).toBe('application/pdf');
    expect(
      storage.validateFile({
        originalname: 'sample.jpg',
        mimetype: 'image/jpeg',
        size: 3,
        buffer: Buffer.from([0xff, 0xd8, 0xff]),
      }),
    ).toBe('image/jpeg');
    expect(
      storage.validateFile({
        originalname: 'sample.png',
        mimetype: 'image/png',
        size: 8,
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      }),
    ).toBe('image/png');
    expect(() =>
      storage.validateFile({
        originalname: 'sample.png',
        mimetype: 'application/pdf',
        size: 5,
        buffer: Buffer.from('%PDF-'),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      storage.validateFile({
        originalname: 'sample.pdf',
        mimetype: 'application/pdf',
        size: 5,
        buffer: Buffer.from('not a pdf'),
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects unsupported content and files over the size limit', async () => {
    const storage = await createStorage();
    expect(() =>
      storage.validateFile({
        originalname: 'sample.gif',
        mimetype: 'image/gif',
        size: 6,
        buffer: Buffer.from('GIF89a'),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      storage.validateFile({
        originalname: 'large.pdf',
        mimetype: 'application/pdf',
        size: 10 * 1024 * 1024 + 1,
        buffer: Buffer.from('%PDF-'),
      }),
    ).toThrow(BadRequestException);
  });

  it('stores bytes under a generated private name and returns the original bytes', async () => {
    const storage = await createStorage();
    const bytes = Buffer.from('%PDF-synthetic sample');
    const storageKey = await storage.save(bytes, 'application/pdf');
    expect(storageKey).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(await storage.read(storageKey)).toEqual(bytes);
    expect((await stat(join(directory, storageKey))).mode & 0o777).toBe(0o600);
    await expect(storage.read('../secret.pdf')).rejects.toThrow();
    await storage.remove(storageKey);
  });

  it('reads and removes only validated keys from the private Blob store', async () => {
    const storage = await createStorage('vercel_blob');
    const storageKey = 'documents/550e8400-e29b-41d4-a716-446655440000.pdf';
    const bytes = Buffer.from('%PDF-synthetic sample');
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    vi.mocked(get).mockResolvedValue({
      statusCode: 200,
      stream: new Response(bytes).body as ReadableStream<Uint8Array>,
      headers: new Headers(),
      blob: {
        url: 'https://private.blob.vercel-storage.com/document.pdf',
        downloadUrl: 'https://private.blob.vercel-storage.com/document.pdf',
        pathname: storageKey,
        contentDisposition: 'attachment',
        cacheControl: 'private, max-age=0',
        uploadedAt: new Date(),
        etag: 'synthetic-etag',
        contentType: 'application/pdf',
        size: bytes.length,
      },
    });

    await expect(storage.read(storageKey)).resolves.toEqual(bytes);
    await storage.remove(storageKey);
    expect(get).toHaveBeenCalledWith(storageKey, { access: 'private' });
    expect(del).toHaveBeenCalledWith(storageKey);
    await expect(storage.read('../secret.pdf')).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
