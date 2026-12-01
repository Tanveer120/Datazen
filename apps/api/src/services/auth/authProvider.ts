export interface AuthResult {
  userId: number;
  username: string;
  displayName: string | null;
  email: string | null;
  passwordHash: string | null;
  authProvider: string;
  isActive: boolean;
  mustChangePassword: boolean;
  failedLoginCount: number;
  lockedUntil: Date | null;
  sessionEpoch: number;
}

export interface AuthProvider {
  readonly providerName: string;
  hashPassword(password: string): Promise<string>;
  verifyPassword(password: string, hash: string): Promise<boolean>;
}
