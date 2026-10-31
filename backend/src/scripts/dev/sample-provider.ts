import { createServer } from 'node:http';

import { verifyGatewayRequest } from '@steai/provider-kit';

const port = Number(option('--port') ?? process.env.PROVIDER_PORT ?? 4100);
const configuredToken =
  option('--token') ??
  process.env.STEAI_VERIFICATION_TOKEN ??
  'steai-dev-token';
const token = configuredToken.startsWith('steai-verification=')
  ? configuredToken
  : `steai-verification=${configuredToken}`;
const gatewayPublicKey =
  option('--gateway-public-key') ?? process.env.GATEWAY_SIGNING_PUBLIC_KEY;
const shouldFail = process.argv.includes('--fail');

if (!gatewayPublicKey) {
  throw new Error(
    'GATEWAY_SIGNING_PUBLIC_KEY or --gateway-public-key is required',
  );
}

const server = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    const body = Buffer.concat(chunks);
    const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`);

    if (
      request.method === 'GET' &&
      url.pathname === '/.well-known/steai-verification.txt'
    ) {
      return respond(response, 200, token, 'text/plain');
    }

    if (request.method !== 'POST' || url.pathname !== '/echo') {
      return respond(response, 404, { error: 'Not found' });
    }

    const verification = verifyGatewayRequest({
      gatewayPublicKey,
      method: request.method,
      url: `http://localhost:${port}${request.url ?? '/'}`,
      headers: Object.fromEntries(
        Object.entries(request.headers).map(([name, value]) => [
          name,
          Array.isArray(value) ? value[0] : value,
        ]),
      ),
      body,
    });
    if (!verification.ok) {
      return respond(response, 401, {
        error:
          'reason' in verification ? verification.reason : 'invalid signature',
      });
    }

    if (shouldFail) {
      return respond(response, 500, { error: 'intentional test failure' });
    }

    let parsedBody: unknown = {};
    try {
      parsedBody = body.length === 0 ? {} : JSON.parse(body.toString('utf8'));
    } catch {
      return respond(response, 400, { error: 'Request body must be JSON' });
    }

    return respond(response, 200, {
      ok: true,
      echo: parsedBody,
      requestId: verification.requestId,
    });
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Sample provider listening at http://localhost:${port}`);
  console.log(`Verification token: ${token}`);
});

function respond(
  response: import('node:http').ServerResponse,
  status: number,
  body: unknown,
  contentType = 'application/json',
): void {
  response.writeHead(status, { 'Content-Type': contentType });
  response.end(
    contentType === 'application/json' ? JSON.stringify(body) : String(body),
  );
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
