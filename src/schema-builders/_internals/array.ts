import { SchemaBuilder } from './shared';

export class ArraySchemaBuilder<Props, Used extends string = never> extends SchemaBuilder<
    'array',
    Props,
    Used,
    unknown[]
> {}

/**
 * Mongoose initializes array paths to `[]`, so no default is needed for an empty array.
 */
export function array<const T>(item: T) {
    return new ArraySchemaBuilder<{ type: T[] }>({ type: [item] });
}
