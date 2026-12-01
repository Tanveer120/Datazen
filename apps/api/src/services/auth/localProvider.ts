import { hash, verify } from "@node-rs/argon2";
import type { AuthProvider } from "./authProvider.js";

const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  algorithm: 2, // Argon2id
};

export const LocalAuthProvider: AuthProvider = {
  providerName: "LOCAL",

  async hashPassword(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  },

  async verifyPassword(password: string, hashed: string): Promise<boolean> {
    return verify(hashed, password);
  },
};
