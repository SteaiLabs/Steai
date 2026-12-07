import { AuthService } from '@/api/auth/auth.service';
import { IS_AUTH_OPTIONAL, IS_PUBLIC } from '@/constants/app.constant';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';

type Marks = Partial<Record<typeof IS_PUBLIC | typeof IS_AUTH_OPTIONAL, true>>;

describe('AuthGuard', () => {
  const payload = { id: 'user-1', role: 0, sessionId: 'session-1' };
  const authService = { verifyAccessToken: jest.fn() };
  let marks: Marks;
  let guard: AuthGuard;

  const reflector = {
    getAllAndOverride: jest.fn((key: keyof Marks) => marks[key]),
  } as unknown as Reflector;

  const run = (authorization?: string) => {
    const request: { headers: Record<string, string>; user?: unknown } = {
      headers: authorization ? { authorization } : {},
    };
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    marks = {};
    authService.verifyAccessToken.mockResolvedValue(payload);
    guard = new AuthGuard(reflector, authService as unknown as AuthService);
  });

  it('lets @Public() routes through without looking at the token', async () => {
    marks[IS_PUBLIC] = true;

    await expect(run('Bearer whatever').result).resolves.toBe(true);
    expect(authService.verifyAccessToken).not.toHaveBeenCalled();
  });

  it('rejects a protected route without a Bearer token', async () => {
    await expect(run().result).rejects.toThrow(UnauthorizedException);
    await expect(run('Basic abc').result).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('verifies the token and exposes the payload as request.user', async () => {
    const { request, result } = run('Bearer good-token');

    await expect(result).resolves.toBe(true);
    expect(authService.verifyAccessToken).toHaveBeenCalledWith('good-token');
    expect(request.user).toEqual(payload);
  });

  it('propagates verification failures', async () => {
    authService.verifyAccessToken.mockRejectedValue(
      new UnauthorizedException(),
    );

    await expect(run('Bearer expired').result).rejects.toThrow(
      UnauthorizedException,
    );
  });

  describe('@AuthOptional()', () => {
    beforeEach(() => {
      marks[IS_AUTH_OPTIONAL] = true;
    });

    it('allows anonymous requests', async () => {
      const { request, result } = run();

      await expect(result).resolves.toBe(true);
      expect(request.user).toBeUndefined();
    });

    it('still verifies a token when one is sent', async () => {
      const { request, result } = run('Bearer good-token');

      await expect(result).resolves.toBe(true);
      expect(request.user).toEqual(payload);
    });

    it('rejects an invalid token instead of treating it as anonymous', async () => {
      authService.verifyAccessToken.mockRejectedValue(
        new UnauthorizedException(),
      );

      await expect(run('Bearer bad').result).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
