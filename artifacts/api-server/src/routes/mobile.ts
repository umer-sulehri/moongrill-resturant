import { stat } from "node:fs/promises";
import path from "node:path";
import { Router, type IRouter, type Request, type Response } from "express";

const router: IRouter = Router();

const NAME = "Moon-Grill.apk";
const FILE = path.resolve(process.env.MOBILE_DIR || "../../mobile/release", NAME);

/** Whether the Android app is ready to download. */
router.get("/mobile", async (_req: Request, res: Response) => {
  const info = await stat(FILE).catch(() => null);
  res.json({ ready: !!info });
});

router.get("/mobile/download", (_req: Request, res: Response) => {
  res.download(FILE, NAME, { headers: { "Content-Type": "application/vnd.android.package-archive" } }, (err) => {
    if (!err || res.headersSent) return;
    res.removeHeader("Content-Disposition");
    res.status(404).json({ error: "The phone app has not been made yet." });
  });
});

export default router;
