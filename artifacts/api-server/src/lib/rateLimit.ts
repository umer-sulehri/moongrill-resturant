import type { NextFunction, Request, Response } from "express";

/** Small in-memory limiter. Enough for one server; use a shared store if the API ever runs on several. */
export class Limiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {
    setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.hits) if (v.resetAt < now) this.hits.delete(k);
    }, windowMs).unref();
  }
  isBlocked(key: string) {
    const h = this.hits.get(key);
    return !!h && h.resetAt > Date.now() && h.count >= this.max;
  }
  add(key: string) {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.resetAt < now)
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
    else h.count += 1;
  }
  clear(key: string) {
    this.hits.delete(key);
  }
}

const publicWrites = new Limiter(40, 10 * 60 * 1000);

/** Slows down visitors who flood the website forms. Staff are not limited. */
export function limitPublicWrites(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (req.method !== "POST" || req.staff || req.path.startsWith("/auth/"))
    return next();
  const key = `${req.ip}:${req.path}`;
  if (publicWrites.isBlocked(key)) {
    res
      .status(429)
      .json({
        error: "Too many requests. Please wait a few minutes and try again.",
      });
    return;
  }
  publicWrites.add(key);
  next();
}
