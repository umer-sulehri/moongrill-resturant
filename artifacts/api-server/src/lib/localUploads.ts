/**
 * Saves uploads in a folder on this computer. Used whenever no cloud bucket is set
 * (PRIVATE_OBJECT_DIR), so receipts and menu photos work on a plain server too.
 */
import crypto from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { HttpError } from "./httpError";

const DIR = path.resolve(process.env.UPLOAD_DIR ?? "../../uploads");
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const usesLocalUploads = () => !process.env.PRIVATE_OBJECT_DIR;

const TYPES: Record<string, { ext: string; magic: RegExp }> = {
  "image/jpeg": { ext: "jpg", magic: /^ffd8ff/ },
  "image/jpg": { ext: "jpg", magic: /^ffd8ff/ },
  "image/png": { ext: "png", magic: /^89504e47/ },
  "image/webp": { ext: "webp", magic: /^52494646.{8}57454250/ },
  "image/gif": { ext: "gif", magic: /^47494638/ },
  "application/pdf": { ext: "pdf", magic: /^25504446/ },
};
export const isAllowedType = (type: string) => type.toLowerCase() in TYPES;

const pending = new Map<string, { name: string; type: string; expires: number }>();

export function createUploadLink(contentType: string) {
  const now = Date.now();
  for (const [k, v] of pending) if (v.expires < now) pending.delete(k);
  const type = contentType.toLowerCase();
  const token = crypto.randomBytes(24).toString("hex");
  const name = `${crypto.randomUUID()}.${TYPES[type].ext}`;
  pending.set(token, { name, type, expires: now + 15 * 60 * 1000 });
  return { uploadURL: `/api/storage/local/${token}`, objectPath: `/objects/uploads/${name}` };
}

export async function receiveUpload(req: Request, token: string) {
  const job = pending.get(token);
  pending.delete(token);
  if (!job || job.expires < Date.now()) throw new HttpError(403, "This upload link has expired. Please try again.");

  await mkdir(DIR, { recursive: true });
  const temp = path.join(DIR, `${token}.part`);
  let size = 0;
  try {
    await pipeline(
      req,
      new Transform({
        transform(chunk, _enc, done) {
          size += chunk.length;
          done(size > MAX_UPLOAD_BYTES ? new HttpError(413, "The file must be under 10 MB.") : null, chunk);
        },
      }),
      createWriteStream(temp),
    );
    const file = await open(temp);
    const { buffer } = await file.read(Buffer.alloc(16), 0, 16, 0);
    await file.close();
    if (!TYPES[job.type].magic.test(buffer.toString("hex")))
      throw new HttpError(400, "This file is not a valid image or PDF.");
    await rename(temp, path.join(DIR, job.name));
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
}

export async function sendUpload(res: Response, objectPath: string) {
  const name = /^\/objects\/uploads\/([a-f0-9-]{36}\.(?:jpg|png|webp|gif|pdf))$/.exec(objectPath)?.[1];
  const file = name && path.join(DIR, name);
  if (!file || !(await stat(file).catch(() => null))) throw new HttpError(404, "File not found");
  res.sendFile(name, { root: DIR });
}
