import type {
    IndexDirection,
    IndexOptions,
} from 'mongoose';
import {
    objectEntries,
    objectKeys,
} from 'ts-extras';
import type {
    Simplify,
    UnknownRecord,
    ValueOf,
} from 'type-fest';

import type { ArraySchemaBuilder } from './array';
import type { BooleanSchemaBuilder } from './boolean';
import type { DateSchemaBuilder } from './date';
import type { Decimal128SchemaBuilder } from './decimal128';
import type { Int32SchemaBuilder } from './int32';
import type { MixedSchemaBuilder } from './mixed';
import type { NumberSchemaBuilder } from './number';
import type { ObjectIdSchemaBuilder } from './object-id';
import type { RefSchemaBuilder } from './ref';
import type { StringSchemaBuilder } from './string';

/**
 * Enum validators accept `null` on optional paths without an explicit enum entry.
 */
export type EnumInput<Value> = EnumObject | readonly Value[];
export type EnumObject = Readonly<Record<string, number | string>>;
export type EnumValue<T, Value> = T extends readonly unknown[] ? T[number] : Extract<ValueOf<T>, Value>;

const conflictingOptions = {
    // A `unique` index takes its direction from `index` only in some option orders.
    index: ['unique'],
    length: [
        'maxlength',
        'minlength',
    ],
    maxlength: ['length'],
    minlength: ['length'],
    set: ['toFixedOnSet'],
    toFixedOnSet: ['set'],
    unique: ['index'],
} as const satisfies Readonly<Record<string, readonly string[]>>;

// Validators are only stored and called by Mongoose, so their value types do not need to match.
type AnyValidator = Omit<Validator<unknown>, 'validator'> & { validator: (value: never) => boolean | Promise<boolean> };
type ConflictingOptions = typeof conflictingOptions;

export type NextSchemaBuilder<
    Kind extends SchemaBuilderKind,
    Props,
    Used extends string,
    Option extends string,
    Added,
> = SchemaBuilderMap<Added & Props, UseOption<Used, Option>>[Kind];

export type OptionGuard<Used extends string, Option extends string> = Option extends Used
    ? { [_ in `Error: '${Option}' is already set or conflicts with another option`]: never }
    : unknown;

export type SchemaBuilderKind = keyof SchemaBuilderMap<unknown, never>;

// Definitions keep this type because Mongoose mistypes the third argument and would reject setters that annotate it.
// eslint-disable-next-line ts/no-explicit-any -- Setters receive uncast input and a varying `this`.
export type Setter = (this: any, value: any, priorValue: any, schemaType: any) => unknown;
export type UseOption<Used extends string, Option extends string> =
  | Option
  | (Option extends keyof ConflictingOptions ? ConflictingOptions[Option][number] : never)
  | Used;

export interface SchemaBuilderMap<Props, Used extends string> {
    array: ArraySchemaBuilder<Props, Used>;
    boolean: BooleanSchemaBuilder<Props, Used>;
    date: DateSchemaBuilder<Props, Used>;
    decimal128: Decimal128SchemaBuilder<Props, Used>;
    int32: Int32SchemaBuilder<Props, Used>;
    mixed: MixedSchemaBuilder<Props, Used>;
    number: NumberSchemaBuilder<Props, Used>;
    objectId: ObjectIdSchemaBuilder<Props, Used>;
    ref: RefSchemaBuilder<Props, Used>;
    string: StringSchemaBuilder<Props, Used>;
}

export interface Validator<Value> {
    message?: string;
    type: string;
    // Mongoose types a validator as either sync or async, so a function returning both fits neither in declared schemas.
    validator: ((value: null | undefined | Value) => boolean) | ((value: null | undefined | Value) => Promise<boolean>);
}

const emptyOptions: ReadonlySet<string> = new Set();

/**
 * Partially configured builders can be reused across schema definitions.
 */
export abstract class SchemaBuilder<
    Kind extends SchemaBuilderKind,
    Props,
    Used extends string,
    Value,
    CastValue = Value,
> {
    // Keeps the type parameters structurally significant so the `this` guards can tell builders apart.
    declare private readonly '~types': {
        castValue: CastValue;
        kind: Kind;
        props: Props;
        used: Used;
        value: Value;
    };

    readonly #definition: Readonly<UnknownRecord>;
    readonly #used: ReadonlySet<string>;

    constructor(definition: UnknownRecord, used: ReadonlySet<string> = emptyOptions) {
        this.#definition = definition;
        this.#used = used;
    }

    // eslint-disable-next-line ts/no-explicit-any -- Mongoose binds the document type for defaults after the builder runs.
    default<T extends ((this: any, doc: any) => null | undefined | Value) | null | Value>(
        this: OptionGuard<Used, 'default'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
        value: T,
    ): NextSchemaBuilder<Kind, Props, Used, 'default', { default: T }> {
        return this.with('default', { default: value });
    }

    immutable(
        this: OptionGuard<Used, 'immutable'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
    ): NextSchemaBuilder<Kind, Props, Used, 'immutable', { immutable: true }> {
        return this.with('immutable', { immutable: true });
    }

    index<T extends boolean | IndexDirection | IndexOptions = true>(
        this: OptionGuard<Used, 'index'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
        value?: T,
    ): NextSchemaBuilder<Kind, Props, Used, 'index', { index: T }> {
        return this.with('index', { index: value ?? true });
    }

    optional(): Simplify<Props> {
        return this.#build() as Simplify<Props>;
    }

    /**
     * Marks the path for removal from `toJSON` output by the normalize plugin.
     */
    private(
        this: OptionGuard<Used, 'private'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
    ): NextSchemaBuilder<Kind, Props, Used, 'private', { private: true }> {
        return this.with('private', { private: true });
    }

    required(): Simplify<Props & { required: true }> {
        return {
            ...this.#build(),
            required: true,
        } as Simplify<Props & { required: true }>;
    }

    select<T extends boolean>(
        this: OptionGuard<Used, 'select'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
        value: T,
    ): NextSchemaBuilder<Kind, Props, Used, 'select', { select: T }> {
        return this.with('select', { select: value });
    }

    /**
     * The setter receives uncast input, including `null`. It also runs on defaults, updates and most query filters, but
     * not on upsert defaults, `mixed` filters, range filters of most types or scalar filters on array paths.
     * `this` may be a document, a query, the schema type or `undefined`; array filters pass the schema type as `priorValue`.
     * Mongoose runs setters in reverse call order: `.trim().set(fn)` passes untrimmed input to `fn`.
     */
    set(
        this: OptionGuard<Used, 'set'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
        setter: Setter,
    ): NextSchemaBuilder<Kind, Props, Used, 'set', { set: Setter }> {
        return this.with('set', { set: setter });
    }

    unique(
        this: OptionGuard<Used, 'unique'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
    ): NextSchemaBuilder<Kind, Props, Used, 'unique', { unique: true }> {
        return this.with('unique', { unique: true });
    }

    /**
     * Mongoose skips validators for `undefined` and passes `null` through.
     */
    validate(
        this: OptionGuard<Used, 'validate'> & SchemaBuilder<Kind, Props, Used, Value, CastValue>,
        validator: (value: CastValue | null) => boolean | Promise<boolean>,
        message?: string,
    ): NextSchemaBuilder<Kind, Props, Used, 'validate', { validate: Array<Validator<unknown>> }> {
        return this.withValidator(
            'validate',
            {
                ...message === undefined ? {} : { message },
                type: 'user defined',
                validator,
            },
        );
    }

    protected with<Next>(option: string, patch: UnknownRecord): Next {
        if (this.#used.has(option)) {
            throw new Error(`Schema option '${option}' is already set or conflicts with another option`);
        }

        const used = new Set(this.#used).add(option);
        (conflictingOptions as Readonly<Record<string, readonly string[] | undefined>>)[option]
            ?.forEach((conflictingOption) => used.add(conflictingOption));

        const Builder = this.constructor as new (definition: UnknownRecord, used: ReadonlySet<string>) => Next;
        return new Builder(
            {
                ...this.#definition,
                ...patch,
            },
            used,
        );
    }

    protected withValidator<Next>(option: string, validator: AnyValidator): Next {
        const validate = this.#definition.validate as AnyValidator[] | undefined;
        return this.with<Next>(
            option,
            {
                validate: [
                    ...validate ?? [],
                    validator,
                ],
            },
        );
    }

    #build(): UnknownRecord {
        // Callers and Mongoose may mutate enum values, validators and index options on built definitions.
        return copyContainers(this.#definition) as UnknownRecord;
    }
}

function copyContainers(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(copyContainers);
    if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
    const entries = objectEntries(value as UnknownRecord);
    for (const entry of entries) entry[1] = copyContainers(entry[1]);
    return Object.fromEntries(entries);
}

export function getEnumValues<Value extends number | string>(
    input: EnumInput<Value>,
    valueType: 'number' | 'string',
): Value[] {
    let values: Value[];
    if (Array.isArray(input)) values = [...input as readonly Value[]];
    else {
        const enumObject = input as EnumObject;
        // Numeric TypeScript enums also map each value back to its name; only such entries are skipped.
        values = objectKeys(enumObject)
            .filter((key) => {
                const value = enumObject[key];
                return typeof value !== 'string' || enumObject[value] !== Number(key);
            })
            .map((key) => enumObject[key])
            .filter((value): value is Value => valueType === 'number' ? typeof value === 'number' : typeof value === 'string');
    }

    // Mongoose treats an empty enum as "no enum" and drops the validator.
    if (!values.length) throw new RangeError(`An enum needs at least one ${valueType} value`);
    return values;
}

export function nativeEnumOption<Value extends number | string>(
    input: EnumInput<Value>,
    valueType: 'number' | 'string',
    message?: string,
) {
    const values = getEnumValues(input, valueType);
    return {
        enum: message === undefined
            ? values
            : {
                message,
                values,
            },
    };
}

export function withMessage<T, Message extends string | undefined>(
    value: T,
    message: Message,
): Message extends string ? [T, Message] : T {
    return (message === undefined
        ? value
        : [
            value,
            message,
        ]) as Message extends string ? [T, Message] : T;
}
