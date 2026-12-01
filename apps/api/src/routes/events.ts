import { Router, type Request, type Response } from "express";
import { authenticate } from "../middleware/auth.js";
import { addSSEClient } from "../services/sseService.js";

const router = Router();

router.get("/events", authenticate, (_req: Request, res: Response) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
  });
  
  // Send an initial ping to establish connection
  res.write("event: connected\ndata: {}\n\n");
  
  // Keep connection alive with a heartbeat every 30s
  const heartbeat = setInterval(() => {
    res.write("event: ping\ndata: {}\n\n");
  }, 30000);

  res.on("close", () => {
    clearInterval(heartbeat);
  });

  addSSEClient(res);
});

export default router;
