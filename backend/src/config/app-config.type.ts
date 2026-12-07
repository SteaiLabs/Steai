export type AppConfig = {
  nodeEnv: string;
  name: string;
  /** Public base URL of the API. */
  url: string;
  port: number;
  debug: boolean;
  apiPrefix: string;
  logLevel: string;
  logService: string;
  corsOrigin: boolean | string | RegExp | (string | RegExp)[];
  /** Default throttler window (ms) and request budget. */
  rateLimitTtl: number;
  rateLimitMax: number;
  /** Stricter throttler for sensitive routes. */
  rateLimitStrictTtl: number;
  rateLimitStrictMax: number;
};
