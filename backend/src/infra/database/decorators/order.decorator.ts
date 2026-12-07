const ORDER_KEY = Symbol.for('order_key');

/** Column position used when AbstractEntity.useDataSource sorts entity metadata. */
export function Order(value: number): PropertyDecorator {
  return (target, propertyKey) =>
    Reflect.defineMetadata(ORDER_KEY, value, target, propertyKey);
}

export function getOrder(
  target: unknown,
  propertyKey: string | symbol,
  defaultVal = 0,
): number {
  if (typeof target !== 'object' || target === null) {
    return defaultVal;
  }

  const order: unknown = Reflect.getMetadata(ORDER_KEY, target, propertyKey);
  return typeof order === 'number' ? order : defaultVal;
}
