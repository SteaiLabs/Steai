/** User-facing messages for unique constraint violations, keyed by constraint name. */
export const UNIQUE_CONSTRAINT_MESSAGES: Readonly<Record<string, string>> =
  Object.freeze({
    UQ_user_username: 'Username must be unique',
    UQ_user_wallet_address: 'Wallet address must be unique',
  });
