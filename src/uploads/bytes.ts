import { File, FileMode } from 'expo-file-system';

// Random access to a file's bytes, so the parsers read only the ranges they need.
export type ByteSource = {
  size: number;
  // Up to `length` bytes from `offset`; fewer at the end of the file.
  read(offset: number, length: number): Promise<Uint8Array>;
};

export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    async read(offset, length) {
      return bytes.slice(Math.max(0, offset), Math.max(0, offset) + length);
    },
  };
}

// Opens the file at `uri` for reading and closes it when `use` finishes.
export async function withFileBytes<T>(uri: string, run: (source: ByteSource) => Promise<T>): Promise<T> {
  const handle = new File(uri).open(FileMode.ReadOnly);
  try {
    return await run({
      size: handle.size ?? 0,
      async read(offset, length) {
        handle.offset = offset;
        return handle.readBytes(length);
      },
    });
  } finally {
    handle.close();
  }
}

export function fileSize(uri: string): number {
  return new File(uri).size;
}
