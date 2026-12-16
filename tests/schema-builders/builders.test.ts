import { Decimal } from 'decimal.js';
import {
    deleteModel,
    model,
    Schema,
    Types,
} from 'mongoose';
import type { InferSchemaType } from 'mongoose';
import type { UnknownRecord } from 'type-fest';
import {
    afterEach,
    describe,
    expectTypeOf,
    it,
} from 'vitest';

import * as s from '../../src/schema-builders';

enum MixedStatus {
    Active = 'active',
    Code = 3,
    Inactive = 'inactive',
}

enum NumericStatus {
    Active = 1,
    Inactive = 2,
}

let modelIndex = 0;
const createModel = (definition: UnknownRecord) => model(`SchemaBuilder${modelIndex++}`, new Schema(definition));

describe('schema builders', () => {
    afterEach(() => deleteModel(/^SchemaBuilder/));

    it.for([
        {
            builder: s.boolean,
            type: Boolean,
        },
        {
            builder: s.date,
            type: Date,
        },
        {
            builder: s.decimal128,
            type: Schema.Types.Decimal128,
        },
        {
            builder: s.int32,
            type: Schema.Types.Int32,
        },
        {
            builder: s.mixed,
            type: Schema.Types.Mixed,
        },
        {
            builder: s.number,
            type: Number,
        },
        {
            builder: s.objectId,
            type: Schema.Types.ObjectId,
        },
        {
            builder: s.string,
            type: String,
        },
    ])('should build $type.name definitions', ({ builder, type }, { expect }) => {
        expect(builder().optional()).toEqual({ type });
        expect(builder().required()).toEqual({
            required: true,
            type,
        });
    });

    it('should build ref and array definitions', ({ expect }) => {
        const item = s.string().trim().required();

        expect(s.ref('User').required()).toEqual({
            ref: 'User',
            required: true,
            type: Schema.Types.ObjectId,
        });

        expect(s.array(item).optional()).toEqual({ type: [item] });
    });

    it('should set common options', ({ expect }) => {
        const defaultValue = () => 'value';

        expect(s.string().default(defaultValue).immutable().private().unique().required()).toEqual({
            default: defaultValue,
            immutable: true,
            private: true,
            required: true,
            type: String,
            unique: true,
        });

        expect(s.boolean().index().optional()).toEqual({
            index: true,
            type: Boolean,
        });

        expect(s.boolean().index(false).optional().index).toBe(false);

        expect(s.date().default(Date.now).index(-1).optional()).toEqual({
            default: Date.now,
            index: -1,
            type: Date,
        });
    });

    it('should leave reused builders and built definitions independent', ({ expect }) => {
        const base = s.int32().min(0);
        const limited = base.max(10).required();
        const unlimited = base.optional();

        expect(limited.validate).toHaveLength(2);
        expect(unlimited.validate).toHaveLength(1);
        limited.validate.push(limited.validate[0]!);
        limited.validate[0]!.message = 'changed';
        expect(base.optional().validate).toHaveLength(1);
        expect(base.optional().validate[0]!.message).not.toBe('changed');

        const status = s.string().enum(['on']);
        (status.optional().enum as string[]).push('off');
        expect(status.optional().enum).toEqual(['on']);

        const indexed = s.number().index({ partialFilterExpression: { score: { $gt: 5 } } });
        indexed.optional().index.partialFilterExpression.score.$gt = 10;
        expect(indexed.required().index.partialFilterExpression.score.$gt).toBe(5);
    });

    it('should reject repeated and conflicting options at runtime', ({ expect }) => {
        const trimmed = s.string().trim();
        const withLength = s.string().length(8);
        const withMaxlength = s.string().maxlength(8);
        const indexed = s.string().index(-1);

        // @ts-expect-error Each option can be set once.
        expect(() => trimmed.trim()).toThrow('\'trim\' is already set or conflicts with another option');
        // @ts-expect-error Common options also reject repeated calls.
        expect(() => s.boolean().unique().unique()).toThrow('\'unique\' is already set');
        // @ts-expect-error `length` sets `maxlength`.
        expect(() => withLength.maxlength(9)).toThrow('\'maxlength\' is already set');
        // @ts-expect-error `maxlength` conflicts with `length`.
        expect(() => withMaxlength.length(9)).toThrow('\'length\' is already set');
        // @ts-expect-error `index` conflicts with `unique`.
        expect(() => indexed.unique()).toThrow('\'unique\' is already set');
    });

    it('should add custom validators alongside built-in ones', async ({ expect }) => {
        const isEven = (value: null | number) => value === null || value % 2 === 0;
        const TestModel = createModel({ value: s.int32().min(0).validate(isEven, 'not even').optional() });

        await expect(TestModel.validate({ value: '2' })).resolves.toEqual({ value: 2 });
        await expect(TestModel.validate({ value: 3 })).rejects.toMatchObject({
            errors: {
                value: {
                    kind: 'user defined',
                    message: 'not even',
                },
            },
        });

        await expect(TestModel.validate({ value: -2 })).rejects.toMatchObject({ errors: { value: { kind: 'min' } } });
    });

    describe('string', () => {
        it('should set text options and length limits with optional messages', ({ expect }) => {
            expect(s.string().trim().lowercase().minlength(2).maxlength(8, 'too long').optional()).toEqual({
                lowercase: true,
                maxlength: [
                    8,
                    'too long',
                ],
                minlength: 2,
                trim: true,
                type: String,
            });

            expect(s.string().length(8, 'exact').optional()).toMatchObject({
                maxlength: [
                    8,
                    'exact',
                ],
                minlength: [
                    8,
                    'exact',
                ],
            });
        });

        it('should take enum values from arrays and the string values of TypeScript enums', ({ expect }) => {
            expect(s.string().enum(MixedStatus).optional().enum).toEqual([
                'active',
                'inactive',
            ]);

            const status = s.string().enum(['on'], 'not allowed').optional();
            expectTypeOf(status.enum).toEqualTypeOf<{ message: 'not allowed'; values: Array<'on'> }>();
            expect(status.enum).toEqual({
                message: 'not allowed',
                values: ['on'],
            });
        });
    });

    describe('enum', () => {
        it('should keep values of plain objects whose keys look numeric', ({ expect }) => {
            expect(s.string().enum({
                200: 'ok',
                404: 'missing',
            }).optional().enum).toEqual([
                'ok',
                'missing',
            ]);
        });

        it.for([
            {
                build: () => s.string().enum(NumericStatus),
                name: 'string builder given a numeric enum',
            },
            {
                build: () => s.int32().enum([]),
                name: 'empty array',
            },
        ])('should reject an enum without values ($name)', ({ build }, { expect }) => {
            expect(build).toThrow(RangeError);
        });
    });

    describe('number', () => {
        it('should take numeric enum values without the reverse mapping and set min with a message', ({ expect }) => {
            expect(s.number().enum(NumericStatus).min(0, 'negative').optional()).toEqual({
                enum: [
                    1,
                    2,
                ],
                min: [
                    0,
                    'negative',
                ],
                type: Number,
            });

            expect(s.number().enum(MixedStatus).optional().enum).toEqual([3]);
            expect(s.number().enum([1], 'not allowed').optional().enum).toEqual({
                message: 'not allowed',
                values: [1],
            });
        });
    });

    describe('int32', () => {
        it.for([
            {
                expected: undefined,
                value: 0,
            },
            {
                expected: undefined,
                value: 10,
            },
            {
                expected: undefined,
                value: null,
            },
            {
                expected: {
                    kind: 'min',
                    message: 'Path `value` (-1) is less than minimum allowed value (0).',
                },
                value: -1,
            },
            {
                expected: {
                    kind: 'max',
                    message: 'too high',
                },
                value: 11,
            },
        ])('should validate inclusive limits for $value', async ({ expected, value }, { expect }) => {
            const TestModel = createModel({ value: s.int32().min(0).max(10, 'too high').optional() });
            const doc = new TestModel({ value });
            if (expected) await expect(doc.validate()).rejects.toMatchObject({ errors: { value: expected } });
            else {
                await doc.validate();
                expect(doc.get('value')).toBe(value);
            }
        });

        it('should validate enum values from TypeScript enums', async ({ expect }) => {
            const TestModel = createModel({ value: s.int32().enum(NumericStatus).optional() });

            await expect(TestModel.validate({ value: '2' })).resolves.toEqual({ value: NumericStatus.Inactive });
            await expect(TestModel.validate({ value: 3 })).rejects.toMatchObject({
                errors: {
                    value: {
                        kind: 'enum',
                        message: 'Path `value` (`3`) is not a valid enum value.',
                    },
                },
            });
        });

        it.for([
            Number.NaN,
            Number.POSITIVE_INFINITY,
            Number.NEGATIVE_INFINITY,
        ])('should reject %s as a limit', (limit, { expect }) => {
            expect(() => s.int32().min(limit)).toThrow(RangeError);
            expect(() => s.int32().max(limit)).toThrow(RangeError);
        });
    });

    describe('decimal128', () => {
        it.for([
            {
                expected: '12.30',
                value: '12.30',
            },
            {
                expected: '0.00000001',
                value: '1E-8',
            },
            {
                expected: '0.00000000',
                value: '0E-8',
            },
            {
                expected: '-0.000000150',
                value: '-1.50E-7',
            },
            {
                expected: '-0.00000000',
                value: '-0E-8',
            },
            {
                expected: '1000',
                value: '1E+3',
            },
            {
                expected: '9007199254740993',
                value: '9007199254740993',
            },
            {
                expected: 'NaN',
                value: 'NaN',
            },
            {
                expected: '-Infinity',
                value: '-Infinity',
            },
            {
                expected: undefined,
                value: null,
            },
            {
                expected: undefined,
                value: undefined,
            },
        ])('should read $value as $expected with setToStringGetter', ({ expected, value }, { expect }) => {
            const definition = s.decimal128().setToStringGetter().optional();

            expect(definition.get(typeof value === 'string' ? Types.Decimal128.fromString(value) : value)).toBe(expected);
        });

        it.for([
            {
                expected: '1.23',
                places: undefined,
                value: '1.239',
            },
            {
                expected: '-1.23',
                places: undefined,
                value: '-1.239',
            },
            {
                expected: '1.2390',
                places: 4,
                value: 1.239,
            },
            {
                expected: '0.00',
                places: 2,
                value: 0,
            },
            {
                expected: '7',
                places: 0,
                value: '7.89',
            },
            {
                expected: '9007199254740993.13',
                places: 2,
                rounding: Decimal.ROUND_HALF_UP,
                value: new Decimal('9007199254740993.125'),
            },
            {
                expected: undefined,
                places: undefined,
                value: null,
            },
            {
                expected: undefined,
                places: undefined,
                value: undefined,
            },
        ])('should store $value as $expected with toFixedOnSet($places)', (
            {
                expected,
                places,
                rounding,
                value,
            },
            { expect },
        ) => {
            expect(s.decimal128().toFixedOnSet(places, rounding).optional().set(value)).toBe(expected);
        });

        it('should store the rounded value and read it back as a string through Mongoose', ({ expect }) => {
            const TestModel = createModel({ amount: s.decimal128().toFixedOnSet(8).setToStringGetter().optional() });
            const doc = new TestModel({ amount: '0.000000019' });

            expect(doc.get('amount')).toBe('0.00000001');
            expect(doc.get('amount', null, { getters: false })).toBeInstanceOf(Types.Decimal128);
        });
    });

    describe('types', () => {
        it('should infer schema types from built definitions while storing string-getter decimals as Decimal128', ({ expect }) => {
            const schema = new Schema({
                amount: s.decimal128().setToStringGetter().required(),
                rawAmount: s.decimal128().required(),
                status: s.string().enum([
                    'on',
                    'off',
                ]).required(),
                tags: s.array(s.string().required()).required(),
                user: s.ref('User').optional(),
            });

            type Schema = InferSchemaType<typeof schema>;
            expectTypeOf<Schema['amount']>().toEqualTypeOf<string>();
            expectTypeOf<Schema['rawAmount']>().toEqualTypeOf<Types.Decimal128>();
            expectTypeOf<Schema['status']>().toEqualTypeOf<'off' | 'on'>();
            expectTypeOf<Schema['tags']>().toEqualTypeOf<string[]>();
            expectTypeOf<Schema['user']>().toEqualTypeOf<null | Types.ObjectId | undefined>();
            expect(schema.path('amount')).toBeInstanceOf(Schema.Types.Decimal128);
        });

        it('should accept string-getter decimals, validators and spread definitions in declared schemas', () => {
            interface Data {
                amount: string;
                count: number;
                enabled: boolean;
                name: string;
            }

            expectTypeOf(new Schema<Data>({
                amount: s.decimal128().default('0').toFixedOnSet().setToStringGetter().required(),
                count: s.int32().default(0).min(0).required(),
                name: s.string().validate(async (value) => value !== 'admin').required(),
                enabled: {
                    ...s.boolean().default(true).required(),
                    validate: { validator: (value: boolean) => value },
                },
            })).toExtend<Schema<Data>>();
        });

        it('should narrow enum values and reject mismatched inputs', () => {
            expectTypeOf(s.number().enum(NumericStatus).optional().enum)
                .toEqualTypeOf<Array<NumericStatus.Active | NumericStatus.Inactive>>();

            // @ts-expect-error Defaults must match the value type.
            expectTypeOf(s.string().default).toBeCallableWith(1);
            // @ts-expect-error Enum values must match the value type.
            expectTypeOf(s.int32().enum).toBeCallableWith(['1']);
            // @ts-expect-error Validators receive the cast value.
            expectTypeOf(s.int32().validate).toBeCallableWith((value: string) => value === '1');
        });
    });
});
