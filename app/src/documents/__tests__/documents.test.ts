import { enabledApps, moreApps } from '@/apps/registry';
import { mockDocumentsApi } from '@/mocks/documents';

import { createDocumentsApi } from '../api';
import { formatBytes } from '../format';

jest.mock('@/mocks/uploads', () => ({
  mockAsset: (id: string) =>
    id === 'big' ? { ready: true, byteSize: 3 * 1024 ** 3, fullUrl: 'file:///big.pdf' } : undefined,
}));

describe('formatBytes', () => {
  it('reads like a file size', () => {
    expect(formatBytes(193)).toBe('193 bytes');
    expect(formatBytes(2_480_000)).toBe('2.4 MB');
    expect(formatBytes(2 * 1024 ** 3)).toBe('2 GB');
  });
});

describe('the registry', () => {
  const has = () => true;
  it('lists Documents as a beta beside Notes, until Notes is retired', () => {
    const ids = (retired: boolean) => enabledApps(moreApps, has, retired).map((a) => a.id);
    expect(ids(false)).toEqual(expect.arrayContaining(['notes', 'documents']));
    expect(ids(true)).not.toContain('notes');
    expect(ids(true)).toContain('documents');
    expect(moreApps.find((a) => a.id === 'documents')?.beta).toBe(true);
  });
});

describe('mockDocumentsApi', () => {
  it('moves a deleted document to Recently deleted, and back', async () => {
    const note = await mockDocumentsApi.createNote('kiama', { title: ' Test ', content: 'Hi', folderId: null });
    expect(note.title).toBe('Test');
    await mockDocumentsApi.remove(note.id);
    expect((await mockDocumentsApi.documents('kiama', null)).map((d) => d.id)).not.toContain(note.id);
    const deleted = await mockDocumentsApi.deleted('kiama');
    expect(deleted.find((d) => d.id === note.id)?.purgeAt).toBeGreaterThan(Date.now() / 1000);
    await mockDocumentsApi.restore(note.id);
    expect((await mockDocumentsApi.documents('kiama', null)).map((d) => d.id)).toContain(note.id);
  });

  it('refuses a PDF past the unit’s quota', async () => {
    await expect(mockDocumentsApi.createPdf('kiama', 'big', {})).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
  });
});

describe('createDocumentsApi', () => {
  it('creates a PDF from an uploaded asset', async () => {
    const request = jest.fn().mockResolvedValue({ createDocument: { id: 'd1' } });
    await createDocumentsApi(request).createPdf('L1', 'a1', { folderId: 'f1' });
    expect(request.mock.calls[0][0]).toContain('createDocument');
    expect(request.mock.calls[0][1]).toMatchObject({ locationId: 'L1' });
    expect(JSON.stringify(request.mock.calls[0][1])).toContain('a1');
  });
});
