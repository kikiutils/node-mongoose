import type {
    EnumInput,
    EnumValue,
    NextSchemaBuilder,
    OptionGuard,
} from './shared';
import {
    getEnumValues,
    SchemaBuilder,
    withMessage,
} from './shared';

type Next<Props, Used extends string, Option extends string, Added> = NextSchemaBuilder<
    'number',
    Props,
    Used,
    Option,
    Added
>;

type This<Props, Used extends string, Option extends string> =
  & NumberSchemaBuilder<Props, Used>
  & OptionGuard<Used, Option>;

export class NumberSchemaBuilder<
    Props = { type: NumberConstructor },
    Used extends string = never,
> extends SchemaBuilder<'number', Props, Used, number> {
    /**
     * Accepts an array or a TypeScript enum object, whose numeric values are used.
     */
    enum<const T extends EnumInput<number>, Message extends string | undefined = undefined>(
        this: This<Props, Used, 'enum'>,
        values: T,
        message?: Message,
    ): Next<
        Props,
        Used,
        'enum',
        {
            enum: Message extends string
                ? {
                    message: Message;
                    values: Array<EnumValue<T, number>>;
                }
                : Array<EnumValue<T, number>>;
        }
    > {
        const enumValues = getEnumValues(values, 'number');
        return this.with(
            'enum',
            {
                enum: message === undefined
                    ? enumValues
                    : {
                        message,
                        values: enumValues,
                    },
            },
        );
    }

    min<T extends number, Message extends string | undefined = undefined>(
        this: This<Props, Used, 'min'>,
        value: T,
        message?: Message,
    ): Next<Props, Used, 'min', { min: Message extends string ? [T, Message] : T }> {
        return this.with('min', { min: withMessage(value, message) });
    }
}

export function number() {
    return new NumberSchemaBuilder({ type: Number });
}
