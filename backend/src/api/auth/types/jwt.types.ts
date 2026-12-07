import type { Uuid } from '@/common/types';
import type { UserRole } from '@/constants/user-role';

/** Claims of the short-lived access token. */
export type JwtPayloadType = {
  id: string;
  role: UserRole;
  sessionId: string;
  iat: number;
  exp: number;
};

/** Claims of the refresh token; `hash` must match the stored session hash. */
export type JwtRefreshPayloadType = {
  sessionId: Uuid;
  hash: string;
  iat: number;
  exp: number;
};
