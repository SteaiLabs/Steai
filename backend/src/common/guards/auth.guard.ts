import { AuthService } from '@/api/auth/auth.service';
import { IS_AUTH_OPTIONAL, IS_PUBLIC } from '@/constants/app.constant';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';

/**
 * Global guard: every route needs a valid Bearer access token unless it is
 * marked @Public() (no check) or @AuthOptional() (checked only when present).
 * The verified payload is stored on `request.user` for @CurrentUser().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isMarked(context, IS_PUBLIC)) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const accessToken = bearerToken(request);

    if (!accessToken) {
      if (this.isMarked(context, IS_AUTH_OPTIONAL)) {
        return true;
      }
      throw new UnauthorizedException();
    }

    request['user'] = await this.authService.verifyAccessToken(accessToken);
    return true;
  }

  private isMarked(context: ExecutionContext, key: string): boolean {
    return !!this.reflector.getAllAndOverride<boolean>(key, [
      context.getHandler(),
      context.getClass(),
    ]);
  }
}

function bearerToken(request: Request): string | undefined {
  const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
  return scheme === 'Bearer' ? token : undefined;
}
