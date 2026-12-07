/** Postgres connection settings read from DATABASE_* variables. */
export type DatabaseConfig = {
  type: string;
  host: string;
  port: number;
  name: string;
  username: string;
  password: string;
  logging: boolean;
  /** Must stay false outside throwaway databases; schema changes go through migrations. */
  synchronize: boolean;
  maxConnections: number;
  sslEnabled: boolean;
  rejectUnauthorized: boolean;
  /** PEM material for TLS connections. */
  ca?: string;
  key?: string;
  cert?: string;
};
