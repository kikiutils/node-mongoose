import { Schema } from 'mongoose';

import type {
    EnumInput,
    NextSchemaBuilder,
    OptionGuard,
    Validator,
} from './shared';
import {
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

const defaultLimitMessages = {
    max: 'Path `{PATH}` ({VALUE}) is more than maximum allowed value ({MAX}).',
    min: 'Path `{PATH}` ({VALUE}) is less than minimum allowed value ({MIN}).',
};

/**
 * Mongoose has no `enum`, `min` or `max` for Int32, so these are added as validators.
 */
export class Int32SchemaBuilder<
    Props = { type: typeof Schema.Types.Int32 },
    Used extends string = never,
> extends SchemaBuilder<'int32', Props, Used, number> {
    enum(this: This<Props, Used, 'enum'>, values: EnumInput<number>, message?: string): Next<Props, Used, 'enum'> {
        return this.withValidator('enum', createEnumValidator(values, message));
    }

    max(this: This<Props, Used, 'max'>, value: number, message?: string): Next<Props, Used, 'max'> {
        return this.withValidator('max', createLimitValidator('max', value, message));
    }

    min(this: This<Props, Used, 'min'>, value: number, message?: string): Next<Props, Used, 'min'> {
        return this.withValidator('min', createLimitValidator('min', value, message));
    }
}

function createEnumValidator(input: EnumInput<number>, message = 'Path `{PATH}` (`{VALUE}`) is not a valid enum value.') {
    const enumValues = getEnumValues(input, 'number');
    const allowedValues = new Set(enumValues);
    return {
        enumValues,
        message,
        type: 'enum',
        validator: (value: null | number | undefined) => value === null || value === undefined || allowedValues.has(value),
    };
}

function createLimitValidator(type: 'max' | 'min', limit: number, message = defaultLimitMessages[type]) {
    if (!Number.isFinite(limit)) throw new RangeError(`Int32 ${type} limit must be finite`);
    return {
        message,
        [type]: limit,
        type,
        validator: (value: null | number | undefined) => value === null || value === undefined
          || (type === 'min' ? value - limit >= 0 : value - limit <= 0),
    };
}

export function int32() {
    return new Int32SchemaBuilder({ type: Schema.Types.Int32 });
}
