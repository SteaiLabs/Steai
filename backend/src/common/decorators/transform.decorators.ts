import { Transform } from 'class-transformer';

/** Transform applied only when plain request data becomes a DTO instance. */
const onInput = (fn: (value: any) => unknown): PropertyDecorator =>
  Transform(({ value }) => fn(value), { toClassOnly: true });

/** Applies `fn` to a value or to every element of an array value. */
const eachOrOne = <T>(value: T | T[], fn: (item: T) => unknown) =>
  Array.isArray(value) ? value.map(fn) : fn(value);

const collapseWhitespace = (text: string) =>
  text.trim().replaceAll(/\s\s+/g, ' ');

/** Trims and collapses repeated whitespace (string or string[]), in both directions. */
export function Trim(): PropertyDecorator {
  return Transform(({ value }) =>
    eachOrOne(value as string | string[], collapseWhitespace),
  );
}

/** Query-string booleans: `'true'`/`'false'` become booleans, anything else is kept. */
export const ToBoolean = (): PropertyDecorator =>
  onInput((value) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );

export const ToNumber = (): PropertyDecorator =>
  onInput((value) => (value === undefined ? undefined : Number(value)));

/** Wraps a single query value in an array (`?tag=a` and `?tag=a&tag=b` both give string[]). */
export const ToArray = (): PropertyDecorator =>
  onInput((value) =>
    value === undefined ? undefined : Array.isArray(value) ? value : [value],
  );

export const ToLowerCase = (): PropertyDecorator =>
  onInput((value) =>
    value == null
      ? undefined
      : eachOrOne(value as string | string[], (text) => text.toLowerCase()),
  );

export const ToUpperCase = (): PropertyDecorator =>
  onInput((value) =>
    value == null
      ? undefined
      : eachOrOne(value as string | string[], (text) => text.toUpperCase()),
  );

/** Accepts `1,2,3`, repeated params or a single value and returns number[]. */
export const ToNumberArray = (): PropertyDecorator =>
  onInput((value) => {
    if (value == null) return value;
    if (typeof value === 'string') {
      return value.split(',').map((part) => Number(part.trim()));
    }
    return Array.isArray(value) ? value.map(Number) : [Number(value)];
  });
