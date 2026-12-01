import type { Response } from "express";
import { logger } from "../config/logger.js";

// Store all active SSE connections
const clients = new Set<Response>();

/**
 * Add a client to the SSE broadcaster
 */
export function addSSEClient(res: Response) {
  clients.add(res);

  // Remove client when connection closes
  res.on("close", () => {
    clients.delete(res);
  });
}

/**
 * Broadcast an event to all connected clients
 */
export function broadcastEvent(event: string, data: any) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  
  for (const client of clients) {
    try {
      client.write(payload);
    } catch (err) {
      logger.error({ err }, "Failed to write to SSE client");
      clients.delete(client);
    }
  }
}
