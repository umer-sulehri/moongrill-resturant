import { stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { Router, type IRouter, type Request, type Response } from "express";

const router: IRouter = Router();

const FOLDER = path.resolve(process.env.DESKTOP_DIR || "../../desktop/release");
const FILES: Record<string, string> = {
  windows: "Moon-Grill-Windows.exe",
  mac: "Moon-Grill-Mac.dmg",
};

/** Which installers are ready, and the addresses other computers in the restaurant can use. */
router.get("/desktop", async (_req: Request, res: Response) => {
  const files = await Promise.all(
    Object.entries(FILES).map(async ([platform, name]) => {
      const info = await stat(path.join(FOLDER, name)).catch(() => null);
      return { platform, sizeMb: info && Math.round(info.size / 1e6), builtAt: info?.mtime.toISOString() ?? null };
    }),
  );
  const addresses = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
  res.json({ files, addresses });
});

router.get("/desktop/download/:platform", (req: Request, res: Response) => {
  const name = FILES[String(req.params.platform)];
  res.download(path.join(FOLDER, name), name, (err) => {
    if (!err || res.headersSent) return;
    res.status(404).json({ error: "This installer has not been made yet." });
  });
});

export default router;
