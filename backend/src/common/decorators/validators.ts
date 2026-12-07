import { StrKey } from '@stellar/stellar-sdk';
import {
  registerDecorator,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';
import ms from 'ms';

/** Registers a single-value class-validator rule under `name`. */
function rule(
  name: string,
  isValid: (value: unknown) => boolean,
  message: string,
  options?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol) => {
    registerDecorator({
      name,
      target: object.constructor,
      propertyName: propertyName as string,
      constraints: [],
      options,
      validator: {
        validate: (value: unknown) => isValid(value),
        defaultMessage: () => message,
      },
    });
  };
}

/** Allows `null` and skips the remaining validators for it. */
export function IsNullable(options?: ValidationOptions): PropertyDecorator {
  return ValidateIf((_object, value) => value !== null, options);
}

/** A duration string understood by `ms`, e.g. `15m`, `1d`. */
export const IsMs = (options?: ValidationOptions): PropertyDecorator =>
  rule(
    'isMs',
    (value) =>
      typeof value === 'string' && value.length > 0 && ms(value) !== undefined,
    '$property must be a valid ms format',
    options,
  );

/** A Stellar account public key (`G...`). */
export const IsStellarAddress = (
  options?: ValidationOptions,
): PropertyDecorator =>
  rule(
    'isStellarAddress',
    (value) =>
      typeof value === 'string' && StrKey.isValidEd25519PublicKey(value),
    '$property must be a valid Stellar public address',
    options,
  );
