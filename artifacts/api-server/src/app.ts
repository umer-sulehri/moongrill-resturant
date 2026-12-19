import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { accessGuard } from "./lib/access";
import { limitPublicWrites } from "./lib/rateLimit";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// Set TRUST_PROXY=1 when the API runs behind one reverse proxy, so limits see the real visitor.
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 0));
app.disable("x-powered-by");

// The website and API share one address, so other sites get no access unless listed.
const origins = (process.env.CORS_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
if (origins.length) app.use(cors({ origin: origins, credentials: true }));

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(express.json({ limit: "1mb" }));

app.use("/api", accessGuard, limitPublicWrites, router);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err: Error & { status?: number }, req: Request, res: Response, _next: NextFunction) => {
  const status = err.status && err.status < 500 ? err.status : 500;
  if (status === 500) req.log.error({ err }, "Unhandled error");
  res.status(status).json({ error: status === 500 ? "Something went wrong. Please try again." : err.message });
});

export default app;
