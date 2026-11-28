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
    'string',
    Props,
    Used,
    Option,
    Added
>;

type This<Props, Used extends string, Option extends string> =
  & OptionGuard<Used, Option>
  & StringSchemaBuilder<Props, Used>;

export class StringSchemaBuilder<
    Props = { type: StringConstructor },
    Used extends string = never,
> extends SchemaBuilder<'string', Props, Used, string> {
    /**
     * Accepts an array or a TypeScript enum object, whose string values are used.
     */
    enum<const T extends EnumInput<string>, Message extends string | undefined = undefined>(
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
                    values: Array<EnumValue<T, string>>;
                }
                : Array<EnumValue<T, string>>;
        }
    > {
        const enumValues = getEnumValues(values, 'string');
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

    /**
     * Sets `minlength` and `maxlength` to the same value, in UTF-16 code units.
     */
    length<T extends number, Message extends string | undefined = undefined>(
        this: This<Props, Used, 'length'>,
        value: T,
        message?: Message,
    ): Next<
        Props,
        Used,
        'length',
        {
            maxlength: Message extends string ? [T, Message] : T;
            minlength: Message extends string ? [T, Message] : T;
        }
    > {
        const limit = withMessage(value, message);
        return this.with(
            'length',
            {
                maxlength: limit,
                minlength: limit,
            },
        );
    }

    lowercase(this: This<Props, Used, 'lowercase'>): Next<Props, Used, 'lowercase', { lowercase: true }> {
        return this.with('lowercase', { lowercase: true });
    }

    maxlength<T extends number, Message extends string | undefined = undefined>(
        this: This<Props, Used, 'maxlength'>,
        value: T,
        message?: Message,
    ): Next<Props, Used, 'maxlength', { maxlength: Message extends string ? [T, Message] : T }> {
        return this.with('maxlength', { maxlength: withMessage(value, message) });
    }

    minlength<T extends number, Message extends string | undefined = undefined>(
        this: This<Props, Used, 'minlength'>,
        value: T,
        message?: Message,
    ): Next<Props, Used, 'minlength', { minlength: Message extends string ? [T, Message] : T }> {
        return this.with('minlength', { minlength: withMessage(value, message) });
    }

    trim(this: This<Props, Used, 'trim'>): Next<Props, Used, 'trim', { trim: true }> {
        return this.with('trim', { trim: true });
    }
}

export function string() {
    return new StringSchemaBuilder({ type: String });
}
