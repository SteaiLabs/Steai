import {
  IS_AUTH_OPTIONAL,
  IS_PUBLIC,
  ROLES_KEY,
} from '@/constants/app.constant';
import { UserRole } from '@/constants/user-role';
import { SetMetadata } from '@nestjs/common';

/** Skips AuthGuard and RolesGuard; the route is reachable without a token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Attaches the user when a valid token is sent, but does not require one. */
export const AuthOptional = () => SetMetadata(IS_AUTH_OPTIONAL, true);

/** Restricts the route to the given roles (checked by RolesGuard). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
