/**
 * The photo last made ready to send (`lib/shrinkPhoto`), by the address it was saved at: its
 * bytes as base64, straight from the image tool, so sending it never has to read the file back
 * (reading it back is what failed on an iPhone: the scan never reached the server, 5 Dec). Only
 * the latest is kept. No imports, so `data/sync.ts`, which the node checks load, can read it.
 */
const ready = new Map<string, string>();

export function keepPhotoData(uri: string, base64: string) {
  ready.clear();
  ready.set(uri, base64);
}

export function photoDataFor(uri: string): string | undefined {
  return ready.get(uri);
}
