export const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
]);

export const MAX_FILE_SIZE = 10 * 1024 * 1024;

const MAGIC_SIGNATURES: [string, [number, number[]][]][] = [
  ["image/png", [[0, [0x89, 0x50, 0x4e, 0x47]]]],
  ["image/jpeg", [[0, [0xff, 0xd8, 0xff]]]],
  ["image/gif", [[0, [0x47, 0x49, 0x46]]]],
  [
    "image/webp",
    [
      [0, [0x52, 0x49, 0x46, 0x46]],
      [8, [0x57, 0x45, 0x42, 0x50]],
    ],
  ],
  ["image/avif", [[4, [0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69]]]],
];

export function detectMimeType(data: Uint8Array): string | null {
  if (data.length < 12) return null;
  const match = MAGIC_SIGNATURES.find(([, parts]) =>
    parts.every(([offset, bytes]) => bytes.every((b, i) => data[offset + i] === b)),
  );
  return match ? match[0] : null;
}

export function extractExtension(filename: string): string {
  return filename.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? "";
}

export function getR2KeyPrefix(): string {
  return process.env.R2_KEY_PREFIX ?? "uploads/firefly/";
}

export function generateFireflyR2Key(filename: string): string {
  const ext = extractExtension(filename);
  return `${getR2KeyPrefix()}${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
}

export function validateUpload(data: Uint8Array, declaredMime: string): string | null {
  if (data.length > MAX_FILE_SIZE) {
    return `File too large: ${(data.length / 1024 / 1024).toFixed(1)}MB exceeds ${MAX_FILE_SIZE / 1024 / 1024}MB limit`;
  }
  if (!ALLOWED_MIME_TYPES.has(declaredMime)) {
    return `Unsupported file type: ${declaredMime}`;
  }

  const detected = detectMimeType(data);
  if (!detected) {
    return "File content does not match any supported image format";
  }
  if (detected !== declaredMime) {
    return `MIME type mismatch: declared ${declaredMime} but content is ${detected}`;
  }

  return null;
}
