/**
 * File access used by menu packages (export, import, backups). The tablet uses the app's
 * private storage (see storage.ts); tests use the in-memory version below.
 */
export interface FileWriter {
  write(chunk: Uint8Array): Promise<void>
  /** Finishes the file and returns its size in bytes. */
  close(): Promise<number>
  abort(): Promise<void>
}

export interface FileStore {
  /** Reads a bundled (inside the APK) or device (private storage) file. */
  read(storage: 'bundled' | 'device', relPath: string): Promise<Blob>
  writer(relPath: string): Promise<FileWriter>
  move(from: string, to: string): Promise<void>
  remove(relPath: string): Promise<void>
}

export function memoryFileStore(bundled: Record<string, Uint8Array> = {}): FileStore & { files: Map<string, Blob> } {
  const files = new Map<string, Blob>()
  return {
    files,
    async read(storage, relPath) {
      const b = storage === 'bundled' ? (bundled[relPath] ? new Blob([bundled[relPath] as BlobPart]) : undefined) : files.get(relPath)
      if (!b) throw new Error(`File not found: ${relPath}`)
      return b
    },
    async writer(relPath) {
      const parts: Uint8Array[] = []
      let size = 0
      return {
        async write(chunk) {
          parts.push(chunk.slice())
          size += chunk.byteLength
        },
        async close() {
          files.set(relPath, new Blob(parts as BlobPart[]))
          return size
        },
        async abort() {
          parts.length = 0
        },
      }
    },
    async move(from, to) {
      const b = files.get(from)
      if (!b) throw new Error(`File not found: ${from}`)
      files.set(to, b)
      files.delete(from)
    },
    async remove(relPath) {
      files.delete(relPath)
    },
  }
}
