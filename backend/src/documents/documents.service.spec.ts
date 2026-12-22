import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentStorageService } from './document-storage.service.js';
import { DocumentsService } from './documents.service.js';

describe('DocumentsService private Blob uploads', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function createService() {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const prisma = {
      application: {
        findUnique: vi.fn().mockResolvedValue({ id: 'SYNTHETIC-APP-001' }),
      },
    };
    const storage = new DocumentStorageService({
      get: (key: string) =>
        key === 'DOCUMENT_STORAGE_PROVIDER' ? 'vercel_blob' : '',
    } as never);
    return { service: new DocumentsService(prisma as never, storage), prisma };
  }

  it('authorizes a validated private upload request for its target application', async () => {
    const { service, prisma } = createService();
    const pathname = 'documents/550e8400-e29b-41d4-a716-446655440000.jpg';
    const clientPayload = JSON.stringify({
      applicationId: 'SYNTHETIC-APP-001',
      originalFilename: 'identity.jpeg',
      mimeType: 'image/jpeg',
      category: 'IDENTITY_PROOF',
      label: '',
    });

    await expect(
      service.authorizeBlobUpload('SYNTHETIC-APP-001', pathname, clientPayload),
    ).resolves.toBeUndefined();
    expect(prisma.application.findUnique).toHaveBeenCalledWith({
      where: { id: 'SYNTHETIC-APP-001' },
      select: { id: true },
    });
  });

  it('rejects upload tokens bound to a different application', async () => {
    const { service, prisma } = createService();

    await expect(
      service.authorizeBlobUpload(
        'SYNTHETIC-APP-002',
        'documents/550e8400-e29b-41d4-a716-446655440000.pdf',
        JSON.stringify({
          applicationId: 'SYNTHETIC-APP-001',
          originalFilename: 'identity.pdf',
          mimeType: 'application/pdf',
          category: 'IDENTITY_PROOF',
          label: '',
        }),
      ),
    ).rejects.toThrow('The upload details are invalid.');
    expect(prisma.application.findUnique).not.toHaveBeenCalled();
  });
});
