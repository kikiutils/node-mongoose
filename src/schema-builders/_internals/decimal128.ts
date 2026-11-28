import { Decimal } from 'decimal.js';
import { Schema } from 'mongoose';
import type { Types } from 'mongoose';

import { decimal128ToPlainString } from '../../_internals';

import type {
    NextSchemaBuilder,
    OptionGuard,
} from './shared';
import { SchemaBuilder } from './shared';

type This<Props, Used extends string, Option extends string> =
  & Decimal128SchemaBuilder<Props, Used>
  & OptionGuard<Used, Option>;

export class Decimal128SchemaBuilder<
    Props = { type: typeof Schema.Types.Decimal128 },
    Used extends string = never,
> extends SchemaBuilder<'decimal128', Props, Used, number | string | Types.Decimal128, Types.Decimal128> {
    /**
     * Reads the value as a plain-notation string and marks the path for the lean Decimal128 plugin, which converts
     * lean results without invoking this getter.
     *
     * @remarks
     * The definition's `type` is typed as `String` so inferred and declared document types use `string`, while the
     * stored type stays Decimal128. Reads that skip both the getter and the plugins still return Decimal128, such as
     * `get(path, null, { getters: false })`, `toObject()` without getters, and `toJSON()` without getters or the
     * normalize transform.
     */
    setToStringGetter(this: This<Props, Used, 'setToStringGetter'>): Decimal128SchemaBuilder<
      & Omit<Props, 'type'>
      & {
          get: (value?: null | Types.Decimal128) => string | undefined;
          leanDecimal128ToString: true;
          type: StringConstructor;
      },
        'setToStringGetter' | Used
    > {
        return this.with(
            'setToStringGetter',
            {
                get: (value?: null | Types.Decimal128) => value === null || value === undefined
                    ? undefined
                    : decimal128ToPlainString(value),
                leanDecimal128ToString: true,
            },
        );
    }

    /**
     * Decimal.js validates `places` and `rounding` when a value is set, not here.
     */
    toFixedOnSet(
        this: This<Props, Used, 'toFixedOnSet'>,
        places = 2,
        rounding: Decimal.Rounding = Decimal.ROUND_DOWN,
    ): NextSchemaBuilder<
        'decimal128',
        Props,
        Used,
        'toFixedOnSet',
        { set: (value?: null | { toString: () => string }) => string | undefined }
    > {
        return this.with(
            'toFixedOnSet',
            {
                set: (value?: null | { toString: () => string }) => {
                    if (value === null || value === undefined) return undefined;
                    return (Decimal.isDecimal(value) ? value : new Decimal(value.toString())).toFixed(places, rounding);
                },
            },
        );
    }
}

export function decimal128() {
    return new Decimal128SchemaBuilder({ type: Schema.Types.Decimal128 });
}
