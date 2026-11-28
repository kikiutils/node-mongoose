import { Schema } from 'mongoose';

import type {
    EnumInput,
    NextSchemaBuilder,
    OptionGuard,
    Validator,
} from './shared';
import {
    createEnumValidator,
    createLimitValidator,
    getEnumValues,
    SchemaBuilder,
} from './shared';

type Next<Props, Used extends string, Option extends string> = NextSchemaBuilder<
    'int32',
    Props,
    Used,
    Option,
    { validate: Array<Validator<number>> }
>;

type This<Props, Used extends string, Option extends string> =
  & Int32SchemaBuilder<Props, Used>
  & OptionGuard<Used, Option>;

const compare = (value: number, limit: number) => value - limit;

/**
 * Mongoose has no `enum`, `min` or `max` for Int32, so these are added as validators.
 */
export class Int32SchemaBuilder<
    Props = { type: typeof Schema.Types.Int32 },
    Used extends string = never,
> extends SchemaBuilder<'int32', Props, Used, number> {
    /**
     * Accepts an array or a TypeScript enum object, whose numeric values are used.
     */
    enum(this: This<Props, Used, 'enum'>, values: EnumInput<number>, message?: string): Next<Props, Used, 'enum'> {
        return this.withValidator('enum', createEnumValidator(getEnumValues(values, 'number'), message));
    }

    max(this: This<Props, Used, 'max'>, value: number, message?: string): Next<Props, Used, 'max'> {
        assertFiniteLimit('max', value);
        return this.withValidator('max', createLimitValidator('max', value, compare, message));
    }

    min(this: This<Props, Used, 'min'>, value: number, message?: string): Next<Props, Used, 'min'> {
        assertFiniteLimit('min', value);
        return this.withValidator('min', createLimitValidator('min', value, compare, message));
    }
}

function assertFiniteLimit(type: 'max' | 'min', limit: number) {
    if (!Number.isFinite(limit)) throw new RangeError(`Int32 ${type} limit must be finite`);
}

export function int32() {
    return new Int32SchemaBuilder({ type: Schema.Types.Int32 });
}
