/** Redis used for cache, rate limiting and BullMQ queues. */
export type RedisConfig = {
  host?: string;
  port: number;
  password?: string;
  tlsEnabled: boolean;
  /** Key prefix, so several environments can share one Redis. */
  prefix?: string;
};
