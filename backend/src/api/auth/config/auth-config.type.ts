export type AuthConfig = {
  /** Access token signing secret and lifetime (`ms` format, e.g. `1d`). */
  secret: string;
  expires: string;
  /** Refresh token signing secret and lifetime. */
  refreshSecret: string;
  refreshExpires: string;
  /** SEP-10 server key that signs login challenges. */
  stellarSigningSecret: string;
  stellarHomeDomain: string;
  stellarWebAuthDomain: string;
  /** Challenge validity in seconds. */
  stellarChallengeTimeout: number;
};
