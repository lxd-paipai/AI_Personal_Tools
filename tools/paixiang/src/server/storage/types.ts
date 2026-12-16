import type {
  RuntimeKind,
  ServiceRecord,
  ShareRecord,
  ShortLinkRecord
} from '../../shared/types';

export interface BlobReadResult {
  stream: ReadableStream<Uint8Array>;
  size: number;
  contentType: string;
}

export interface StorageRuntimeCapabilities {
  runtime: RuntimeKind;
  blobBackend: 'r2' | 'd1-chunks' | 'local-fs';
  maxFileSizeBytes: number;
}

export interface StorageAdapter {
  getCapabilities(): StorageRuntimeCapabilities;

  // Shares
  createShare(record: ShareRecord): Promise<ShareRecord>;
  getShareByCode(code: string): Promise<ShareRecord | null>;
  getShareById(id: string): Promise<ShareRecord | null>;
  listShares(options?: { onlyPublic?: boolean; includeExpired?: boolean }): Promise<ShareRecord[]>;
  incrementShareDownload(id: string): Promise<{ allowed: boolean; record: ShareRecord | null }>;
  deleteShare(id: string): Promise<boolean>;
  cleanupExpiredShares(): Promise<number>;

  // Binary blobs
  putBlob(
    shareId: string,
    key: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    options: { contentType: string; sizeBytes: number }
  ): Promise<'r2' | 'd1-chunks' | 'local-fs'>;
  getBlob(record: ShareRecord): Promise<BlobReadResult | null>;
  deleteBlob(record: ShareRecord): Promise<void>;

  // External services
  listServices(options?: { onlyPublic?: boolean }): Promise<ServiceRecord[]>;
  getServiceById(id: string): Promise<ServiceRecord | null>;
  getServiceBySlug(slug: string): Promise<ServiceRecord | null>;
  saveService(record: ServiceRecord): Promise<ServiceRecord>;
  deleteService(id: string): Promise<boolean>;

  // Built-in micro-app: shortlinks
  listShortLinks(): Promise<ShortLinkRecord[]>;
  getShortLink(slug: string): Promise<ShortLinkRecord | null>;
  createShortLink(record: ShortLinkRecord): Promise<ShortLinkRecord>;
  incrementShortLinkClicks(slug: string): Promise<void>;
  deleteShortLink(slug: string): Promise<boolean>;
}
