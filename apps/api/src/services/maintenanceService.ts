import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

interface MaintenanceState {
  enabled: boolean;
  updatedAt: string;
  updatedBy?: string;
}

const stateFilePath = path.join(path.resolve(env.AUDIT_FILES_DIR), "maintenance.json");

// In-memory cache to avoid disk reads on every request
let cachedState: MaintenanceState = { enabled: false, updatedAt: new Date().toISOString() };
let isInitialized = false;

function init() {
  if (isInitialized) return;
  try {
    if (fs.existsSync(stateFilePath)) {
      const data = fs.readFileSync(stateFilePath, "utf-8");
      cachedState = JSON.parse(data);
    }
  } catch (err) {
    logger.error({ err }, "Failed to read maintenance.json");
  }
  isInitialized = true;
}

export function isMaintenanceModeEnabled(): boolean {
  init();
  return cachedState.enabled;
}

export function setMaintenanceMode(enabled: boolean, updatedBy?: string): void {
  init();
  cachedState = {
    enabled,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  try {
    fs.mkdirSync(path.dirname(stateFilePath), { recursive: true });
    fs.writeFileSync(stateFilePath, JSON.stringify(cachedState, null, 2), "utf-8");
    logger.info({ enabled, updatedBy }, "Maintenance mode changed");
  } catch (err) {
    logger.error({ err }, "Failed to write maintenance.json");
  }
}
