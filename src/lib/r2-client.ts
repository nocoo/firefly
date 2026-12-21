import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { R2Client } from "@/services/media-service";
import { isLocalE2EMode, resolveLocalR2Path } from "./e2e-local";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} environment variable is not configured`);
  return value;
}

export const getR2PublicUrl = (): string => requireEnv("R2_PUBLIC_URL");

function getR2Config(): R2Config {
  const {
    CF_ACCOUNT_ID: accountId,
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
  } = process.env;
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "R2 credentials not configured: CF_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY required",
    );
  }
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName: requireEnv("R2_BUCKET_NAME"),
    publicUrl: getR2PublicUrl(),
  };
}

let _client: S3Client | undefined;
let _config: R2Config | undefined;

function getClient(): { client: S3Client; config: R2Config } {
  if (!_client || !_config) {
    _config = getR2Config();
    _client = new S3Client({
      region: "auto",
      endpoint: `https://${_config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: _config.accessKeyId,
        secretAccessKey: _config.secretAccessKey,
      },
    });
  }
  return { client: _client, config: _config };
}

async function putObject(
  key: string,
  body: Buffer | Uint8Array,
  contentType: string,
): Promise<{ key: string; url: string }> {
  if (isLocalE2EMode()) {
    const filePath = resolveLocalR2Path(key);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, body);
    return { key, url: `${getR2PublicUrl()}/${key}` };
  }
  const { client, config } = getClient();
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  return { key, url: `${config.publicUrl}/${key}` };
}

export const uploadBufferToR2 = putObject;

async function deleteFromR2(key: string): Promise<void> {
  if (isLocalE2EMode()) {
    try {
      await unlink(resolveLocalR2Path(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    return;
  }
  const { client, config } = getClient();
  await client.send(new DeleteObjectCommand({ Bucket: config.bucketName, Key: key }));
}

export function getR2ClientAdapter(): R2Client {
  return {
    upload: async (key, data, contentType) => {
      await putObject(key, data, contentType);
    },
    delete: deleteFromR2,
  };
}
