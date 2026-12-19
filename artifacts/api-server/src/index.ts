import app from "./app";
import { logger } from "./lib/logger";
import { ensureErpSeeded } from "./lib/seedErp";

const rawPort = process.env["API_PORT"] ?? process.env["PORT"] ?? "5050";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Fills a brand new, empty database. Does nothing once branches exist.
await ensureErpSeeded();

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
