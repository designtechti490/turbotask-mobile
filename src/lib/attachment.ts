export function createAttachmentId() {
  const cryptoObject = (globalThis as typeof globalThis & {
    crypto?: { randomUUID?: () => string };
  }).crypto;

  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();

  const random = Math.random().toString(36).slice(2);
  return `${Date.now().toString(36)}-${random}`;
}

export function getDocumentMimeType(fileName: string, mimeType?: string | null) {
  if (mimeType && mimeType !== 'application/octet-stream') return mimeType;

  const extension = fileName.split('.').pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain',
    csv: 'text/csv',
    md: 'text/markdown',
  };

  return extension ? mimeTypes[extension] ?? 'application/octet-stream' : 'application/octet-stream';
}

export function getImageMimeType(fileName: string, mimeType?: string | null) {
  if (mimeType?.startsWith('image/')) return mimeType;
  const extension = fileName.split('.').pop()?.toLowerCase();
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export function createStorageReference(bucket: 'task-attachments' | 'task-documents', path: string) {
  return `storage://${bucket}/${encodeURIComponent(path)}`;
}

export function parseStorageReference(reference: string) {
  const match = reference.match(/^storage:\/\/(task-attachments|task-documents)\/(.+)$/);
  if (!match) return null;
  try {
    return { bucket: match[1] as 'task-attachments' | 'task-documents', path: decodeURIComponent(match[2]) };
  } catch {
    return null;
  }
}

export function getStoragePathFromSignedUrl(url: string, bucket: 'task-attachments' | 'task-documents') {
  const marker = `/${bucket}/`;
  const markerIndex = url.indexOf(marker);
  if (markerIndex < 0) return null;
  const pathWithQuery = url.slice(markerIndex + marker.length);
  const path = pathWithQuery.split('?')[0];
  if (!path) return null;
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  const btoaFunction = (globalThis as typeof globalThis & {
    btoa?: (value: string) => string;
  }).btoa;
  return btoaFunction ? btoaFunction(binary) : '';
}

export function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) {
        reject(new Error('Não foi possível ler o arquivo.'));
        return;
      }
      resolve(new Uint8Array(reader.result));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler o arquivo.'));
    reader.readAsArrayBuffer(blob);
  });
}
