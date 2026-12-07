import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

type TrackedRequest = Request & { user?: { id?: string } };

/** First hop of X-Forwarded-For (set by the reverse proxy), else the socket address. */
function clientIp(req: TrackedRequest): string {
  const forwarded = req.headers['x-forwarded-for'] as string | undefined;
  return forwarded?.split(',')[0]?.trim() ?? req.ip ?? 'unknown';
}

/**
 * Rate limits per signed-in user when there is one, so users behind a shared
 * NAT or proxy do not exhaust each other's budget; anonymous calls are keyed by IP.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const request = req as TrackedRequest;
    return request.user?.id ? `uid:${request.user.id}` : clientIp(request);
  }

  protected async throwThrottlingException(
    _context: ExecutionContext,
  ): Promise<void> {
    throw new ThrottlerException('Too many requests. Please try again later.');
  }
}
