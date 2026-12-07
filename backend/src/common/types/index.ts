declare const brand: unique symbol;

/** Nominal typing for primitives: `Branded<string, 'Uuid'>` is not assignable from `string`. */
export type Branded<T, Name extends string> = T & { readonly [brand]: Name };

/** Database primary keys. */
export type Uuid = Branded<string, 'Uuid'>;

/** Any class constructor; used by decorators that take a DTO class. */
export type Constructor<T = any, Args extends unknown[] = any[]> = new (
  ...args: Args
) => T;
