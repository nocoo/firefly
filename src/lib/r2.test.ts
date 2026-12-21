import { afterEach, describe, expect, it, vi } from "bun:test";
import {
  detectMimeType,
  extractExtension,
  generateFireflyR2Key,
  getR2KeyPrefix,
  validateUpload,
} from "./r2";

const makeBytes = (header: readonly number[], size = 1024) => {
  const buf = new Uint8Array(size);
  buf.set(header);
  return buf;
};

const HEADERS = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/jpeg": [0xff, 0xd8, 0xff, 0xe0],
  "image/gif": [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
  "image/webp": [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
  "image/avif": [0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66],
} as const;

describe("r2 helpers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["photo.JPG", "jpg"],
    ["my.photo.png", "png"],
    ["noext", ""],
    ["file.", ""],
  ])("extractExtension(%s) -> %s", (input, expected) => {
    expect(extractExtension(input)).toBe(expected);
  });

  it("builds unique R2 keys with default and custom prefix", () => {
    vi.stubEnv("R2_KEY_PREFIX", "");
    delete process.env.R2_KEY_PREFIX;
    expect(getR2KeyPrefix()).toBe("uploads/firefly/");
    expect(generateFireflyR2Key("photo.PNG")).toMatch(/^uploads\/firefly\/[0-9a-f-]{36}\.png$/);
    expect(generateFireflyR2Key("noext")).toMatch(/^uploads\/firefly\/[0-9a-f-]{36}$/);

    vi.stubEnv("R2_KEY_PREFIX", "custom/path/");
    expect(getR2KeyPrefix()).toBe("custom/path/");
    expect(generateFireflyR2Key("a.jpg")).toMatch(/^custom\/path\/[0-9a-f-]{36}\.jpg$/);
    expect(generateFireflyR2Key("a.jpg")).not.toBe(generateFireflyR2Key("a.jpg"));
  });

  it.each(Object.entries(HEADERS))("detects and validates %s", (mime, header) => {
    const bytes = makeBytes(header);
    expect(detectMimeType(bytes)).toBe(mime);
    expect(validateUpload(bytes, mime)).toBeNull();
  });

  it("rejects unknown/short bytes, oversize files, bad MIMEs, and spoofed content", () => {
    expect(detectMimeType(makeBytes([0, 0, 0, 0]))).toBeNull();
    expect(detectMimeType(new Uint8Array([0x89, 0x50]))).toBeNull();
    expect(
      validateUpload(makeBytes(HEADERS["image/jpeg"], 10 * 1024 * 1024), "image/jpeg"),
    ).toBeNull();
    expect(
      validateUpload(makeBytes(HEADERS["image/jpeg"], 11 * 1024 * 1024), "image/jpeg"),
    ).toContain("File too large");
    expect(validateUpload(new TextEncoder().encode("<svg></svg>"), "image/svg+xml")).toContain(
      "Unsupported file type",
    );
    expect(validateUpload(makeBytes(HEADERS["image/png"]), "application/pdf")).toContain(
      "Unsupported file type",
    );
    expect(validateUpload(makeBytes(HEADERS["image/png"]), "image/jpeg")).toContain(
      "MIME type mismatch",
    );
    expect(validateUpload(makeBytes([0x7f, 0x45, 0x4c, 0x46]), "image/png")).toContain(
      "does not match",
    );
  });
});
