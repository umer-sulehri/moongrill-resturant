import { Readable } from "stream";
import {
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from "@workspace/api-zod";
import { Router, type IRouter, type Request, type Response } from "express";
import { eq } from "drizzle-orm";
import { db, ordersTable, purchaseOrdersTable } from "@workspace/db";
import { HttpError } from "../lib/httpError";
import { can } from "../lib/session";
import {
  MAX_UPLOAD_BYTES,
  createUploadLink,
  isAllowedType,
  receiveUpload,
  sendUpload,
  usesLocalUploads,
} from "../lib/localUploads";
import {
  ObjectNotFoundError,
  ObjectStorageService,
} from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();


/**
 * POST /storage/uploads/request-url
 * Generates a presigned upload URL for customer payment receipts (bank transfer / QR)
 * and admin menu product imagery. Validates MIME type and size strictly.
 */
router.post(
  "/storage/uploads/request-url",
  async (req: Request, res: Response) => {
    const parsed = RequestUploadUrlBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Missing or invalid upload fields" });
      return;
    }

    const { name, size, contentType } = parsed.data;
    if (!isAllowedType(contentType)) {
      res
        .status(400)
        .json({ error: "Only JPG, PNG, WebP, GIF, or PDF receipts/images are allowed" });
      return;
    }
    if (size > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: "File size must be under 10 MB" });
      return;
    }

    if (usesLocalUploads()) {
      res.json({ ...createUploadLink(contentType), metadata: { name, size, contentType } });
      return;
    }

    try {
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      const objectPath =
        objectStorageService.normalizeObjectEntityPath(uploadURL);

      res.json(
        RequestUploadUrlResponse.parse({
          uploadURL,
          objectPath,
          metadata: { name, size, contentType },
        }),
      );
    } catch (error) {
      req.log.error({ err: error }, "Error generating upload URL");
      res.status(500).json({ error: "Failed to generate upload URL" });
    }
  },
);

router.put("/storage/local/:token", async (req: Request, res: Response) => {
  await receiveUpload(req, String(req.params.token));
  res.json({ ok: true });
});

router.get(
  "/storage/public-objects/*filePath",
  async (req: Request, res: Response) => {
    try {
      const raw = req.params.filePath;
      const filePath = Array.isArray(raw) ? raw.join("/") : raw;
      const file = await objectStorageService.searchPublicObject(filePath);
      if (!file) {
        res.status(404).json({ error: "File not found" });
        return;
      }

      const response = await objectStorageService.downloadObject(file);
      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));

      if (response.body) {
        const nodeStream = Readable.fromWeb(
          response.body as ReadableStream<Uint8Array>,
        );
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch (error) {
      req.log.error({ err: error }, "Error serving public object");
      res.status(500).json({ error: "Failed to serve public object" });
    }
  },
);

router.get("/storage/objects/*path", async (req: Request, res: Response) => {
  try {
    const raw = req.params.path;
    const wildcardPath = Array.isArray(raw) ? raw.join("/") : raw;
    const objectPath = `/objects/${wildcardPath}`;

    // Payment receipts are private: only staff of that branch who handle orders may open them.
    const [order] = await db
      .select({ branchId: ordersTable.branchId })
      .from(ordersTable)
      .where(eq(ordersTable.receiptUrl, objectPath))
      .limit(1);
    if (order) {
      const ok =
        can(req.staff, "orders.view", "orders.verify_payment") &&
        (req.staff?.canAccessAllBranches || req.staff?.branchId === order.branchId);
      if (!ok) {
        res.status(403).json({ error: "Only staff can open this receipt." });
        return;
      }
      res.setHeader("Cache-Control", "private, no-store");
    }
    // Bills of suppliers are private too.
    const [purchase] = await db
      .select({ branchId: purchaseOrdersTable.branchId })
      .from(purchaseOrdersTable)
      .where(eq(purchaseOrdersTable.receiptUrl, objectPath))
      .limit(1);
    if (purchase) {
      const ok =
        can(req.staff, "purchasing.manage") &&
        (req.staff?.canAccessAllBranches || !purchase.branchId || req.staff?.branchId === purchase.branchId);
      if (!ok) {
        res.status(403).json({ error: "Only staff who buy can open this bill." });
        return;
      }
      res.setHeader("Cache-Control", "private, no-store");
    }
    if (usesLocalUploads()) {
      await sendUpload(res, objectPath);
      return;
    }
    const objectFile =
      await objectStorageService.getObjectEntityFile(objectPath);

    const response = await objectStorageService.downloadObject(objectFile);
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));

    if (response.body) {
      const nodeStream = Readable.fromWeb(
        response.body as ReadableStream<Uint8Array>,
      );
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof ObjectNotFoundError) {
      req.log.warn({ err: error }, "Object not found");
      res.status(404).json({ error: "Object not found" });
      return;
    }
    req.log.error({ err: error }, "Error serving object");
    res.status(500).json({ error: "Failed to serve object" });
  }
});

export default router;
