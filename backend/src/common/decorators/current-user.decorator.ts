import type { JwtPayloadType } from '@/api/auth/types/jwt.types';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Injects the JWT payload that AuthGuard stored on the request, or one of its
 * fields: `@CurrentUser('id') userId: string`.
 */
export const CurrentUser = createParamDecorator(
  (field: keyof JwtPayloadType | undefined, ctx: ExecutionContext) => {
    const request = ctx
      .switchToHttp()
      .getRequest<Request & { user?: JwtPayloadType }>();
    const user = request.user;

    return field ? user?.[field] : user;
  },
);
