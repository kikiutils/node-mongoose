import {
    deleteModel,
    model,
    Schema,
    Types,
} from 'mongoose';
import type {
    Document,
    SchemaOptions,
    ToObjectOptions,
} from 'mongoose';
import type { UnknownRecord } from 'type-fest';
import {
    afterEach,
    describe,
    it,
} from 'vitest';
import type { ExpectStatic } from 'vitest';

import { mongooseNormalizePlugin } from '../../src/plugins/normalize';

interface NormalizedLeaf {
    amount?: unknown;
    id?: unknown;
}

describe('mongooseNormalizePlugin', () => {
    afterEach(() => deleteModel(/^Normalize/));

    it('should normalize output when no original transform exists', ({ expect }) => {
        const schema = new Schema({
            secret: {
                private: true,
                type: String,
            },
        });

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeWithoutTransform', schema);
        const doc = new TestModel({
            __v: 1,
            secret: 'hidden',
        });

        expect(doc.toJSON()).toEqual({ id: doc._id.toHexString() });
    });

    it('should preserve normalization and mutations when the original transform returns undefined', ({ expect }) => {
        const schema = new Schema(
            {
                amount: Schema.Types.Decimal128,
                extra: String,
                secret: {
                    private: true,
                    type: String,
                },
            },
            {
                toJSON: {
                    transform(_doc, ret) {
                        ret.extra = 'retained';
                    },
                },
            },
        );

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeUndefinedTransform', schema);
        const doc = new TestModel({
            __v: 1,
            amount: Types.Decimal128.fromString('1.23'),
            secret: 'hidden',
        });

        const result = doc.toJSON();

        expect(result).toEqual({
            amount: '1.23',
            extra: 'retained',
            id: doc._id.toHexString(),
        });

        expect(doc.secret).toBe('hidden');
        expect(doc.amount).toBeInstanceOf(Types.Decimal128);
    });

    it('should pass normalized output to the original transform and preserve its replacement', ({ expect }) => {
        const replacement = { publicValue: true };
        const schema = new Schema(
            {
                secret: {
                    private: true,
                    type: String,
                },
            },
            {
                toJSON: {
                    transform(_doc, ret) {
                        expect(ret).toHaveProperty('id');
                        expect(ret).not.toHaveProperty('_id');
                        expect(ret).not.toHaveProperty('__v');
                        expect(ret).not.toHaveProperty('secret');

                        return replacement;
                    },
                },
            },
        );

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeReplacementTransform', schema);

        expect(
            new TestModel({
                __v: 1,
                secret: 'hidden',
            }).toJSON(),
        ).toBe(replacement);
    });

    it.for([
        null,
        false,
        0,
        '',
    ])('should preserve an explicit transform return value of %j', (value, { expect }) => {
        const schema = new Schema({}, { toJSON: { transform: () => value } });
        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model(`NormalizeExplicitReturn${String(value)}`, schema);

        expect(new TestModel().toJSON()).toBe(value);
    });

    it('should normalize subdocuments nested in objects, arrays, maps and arrays of arrays', ({ expect }) => {
        const leaf = new Schema({
            amount: Schema.Types.Decimal128,
            secret: {
                private: true,
                type: String,
            },
        });

        const child = new Schema({ leaf });
        const schema = new Schema({
            child,
            children: [child],
            dictionary: {
                of: child,
                type: Map,
            },
            matrix: [[leaf]],
        });

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeChildSchemas', schema);
        const leafValue = {
            amount: '1.23',
            secret: 'hidden',
        };

        const doc = new TestModel({
            child: { leaf: leafValue },
            children: [{ leaf: leafValue }],
            dictionary: { first: { leaf: leafValue } },
            matrix: [[leafValue]],
        });

        const result = doc.toJSON<{
            child?: { leaf?: NormalizedLeaf };
            children?: Array<{ leaf?: NormalizedLeaf }>;
            dictionary?: Record<string, { leaf?: NormalizedLeaf }>;
            matrix?: NormalizedLeaf[][];
        }>();

        const leaves = [
            result.child?.leaf,
            result.children?.[0]?.leaf,
            result.dictionary?.first?.leaf,
            result.matrix?.[0]?.[0],
            (doc.matrix?.[0]?.[0] as unknown as Document | undefined)?.toJSON<NormalizedLeaf>(),
        ];

        for (const entry of leaves) {
            expect(entry).not.toHaveProperty('secret');
            expect(entry?.amount).toBe('1.23');
            expect(typeof entry?.id).toBe('string');
            expect(entry).not.toHaveProperty('_id');
        }
    });

    it('should normalize inline subdocuments', ({ expect }) => {
        const leaf = {
            amount: Schema.Types.Decimal128,
            secret: {
                private: true,
                type: String,
            },
        };

        const schema = new Schema({
            items: [leaf],
            single: { type: leaf },
        });

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeInlineSubdocuments', schema);
        const value = {
            amount: '1.5',
            secret: 'hidden',
        };

        const result = new TestModel({
            items: [value],
            single: value,
        }).toJSON<{
            items?: NormalizedLeaf[];
            single?: NormalizedLeaf;
        }>();

        for (const entry of [
            result.items?.[0],
            result.single,
        ]) {
            expect(entry).toMatchObject({ amount: '1.5' });
            expect(typeof entry?.id).toBe('string');
            expect(entry).not.toHaveProperty('secret');
        }
    });

    it('should not rewrap shared child schemas', ({ expect }) => {
        let transforms = 0;
        const child = new Schema(
            {},
            {
                toJSON: {
                    transform(_doc, ret) {
                        transforms++;
                        return ret;
                    },
                },
            },
        );

        child.plugin(mongooseNormalizePlugin);
        const schema = new Schema({
            left: child,
            right: child,
        });

        schema.plugin(mongooseNormalizePlugin);
        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeSharedChildren', schema);
        const leftId = new Types.ObjectId();
        const rightId = new Types.ObjectId();
        const doc = new TestModel({
            left: { _id: leftId },
            right: { _id: rightId },
        });

        expect(doc.toJSON()).toEqual({
            id: doc._id.toHexString(),
            left: { id: leftId.toHexString() },
            right: { id: rightId.toHexString() },
        });

        expect(transforms).toBe(2);
    });

    it('should reject toJSON option changes after registration', ({ expect }) => {
        const schema = new Schema({ name: String });
        schema.plugin(mongooseNormalizePlugin);

        expect(() => schema.set('toJSON', { virtuals: true })).toThrow('toJSON options cannot be changed');
        schema.set('toObject', { virtuals: true });
        const TestModel = model('NormalizeToObjectOptions', schema);
        const doc = new TestModel();
        expect(doc.toObject()).toHaveProperty('id', doc._id.toHexString());
    });

    it('should resolve the schema even when a data field is named schema', ({ expect }) => {
        const schema = new Schema(
            {
                schema: String,
                secret: {
                    private: true,
                    type: String,
                },
            },
            { suppressReservedKeysWarning: true },
        );

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeSchemaField', schema);
        const result = new TestModel({
            schema: 'value',
            secret: 'hidden',
        }).toJSON();

        expect(result).toMatchObject({ schema: 'value' });
        expect(result).not.toHaveProperty('secret');
    });

    it('should output exponent-notation Decimal128 values in plain notation', ({ expect }) => {
        const schema = new Schema({ amount: Schema.Types.Decimal128 });
        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeDecimalPlainNotation', schema);
        const doc = new TestModel({ amount: Types.Decimal128.fromString('1E-8') });

        expect(doc.toJSON().amount).toBe('0.00000001');
        expect(doc.toJSON({ flattenDecimals: true } as ToObjectOptions).amount).toBe('0.00000001');
    });

    it('should convert Decimal128 values inside arrays and maps', ({ expect }) => {
        const schema = new Schema({
            amounts: [Schema.Types.Decimal128],
            nested: { amounts: [[Schema.Types.Decimal128]] },
            prices: {
                of: Schema.Types.Decimal128,
                type: Map,
            },
        });

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeDecimalCollections', schema);
        const value = Types.Decimal128.fromString('1.5');
        const doc = new TestModel({
            amounts: [
                value,
                null,
            ],
            nested: { amounts: [[value]] },
            prices: { first: value },
        });

        expect(doc.toJSON()).toMatchObject({
            amounts: [
                '1.5',
                null,
            ],
            nested: { amounts: [['1.5']] },
            prices: { first: '1.5' },
        });

        expect(doc.toJSON({ flattenMaps: false }).prices).toEqual(new Map([
            [
                'first',
                '1.5',
            ],
        ]));
    });

    it('should output Decimal128 paths as strings with flattenDecimals or getters', ({ expect }) => {
        const schema = new Schema({
            amount: Schema.Types.Decimal128,
            amounts: [Schema.Types.Decimal128],
            rate: {
                get: (value?: Types.Decimal128) => value && Number(value.toString()),
                type: Schema.Types.Decimal128,
            },
        });

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeDecimalFlatten', schema);
        const doc = new TestModel({
            amount: Types.Decimal128.fromString('12.34'),
            amounts: [Types.Decimal128.fromString('5.6')],
            rate: Types.Decimal128.fromString('0.5'),
        });

        expect(doc.toJSON({ flattenDecimals: true } as ToObjectOptions)).toMatchObject({
            amount: '12.34',
            amounts: ['5.6'],
        });

        expect(doc.toJSON({ getters: true }).rate).toBe('0.5');
    });

    it('should remove a custom dotted version key', ({ expect }) => {
        const schema = new Schema({ name: String }, { versionKey: 'meta.version' });
        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeVersionKey', schema);
        const doc = new TestModel({
            meta: { version: 2 },
            name: 'name',
        });

        expect(doc.toJSON()).toEqual({
            id: doc._id.toHexString(),
            meta: {},
            name: 'name',
        });
    });

    it('should preserve a zero id and null collections while leaving an absent decimal unset', ({ expect }) => {
        const schema = new Schema(
            {
                _id: Number,
                amount: Schema.Types.Decimal128,
                amounts: [Schema.Types.Decimal128],
                prices: {
                    of: Schema.Types.Decimal128,
                    type: Map,
                },
            },
            { versionKey: false },
        );

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeOptionalDecimal', schema);
        expect(new TestModel({
            _id: 0,
            amounts: null,
            prices: null,
        }).toJSON()).toStrictEqual({
            amounts: null,
            id: 0,
            prices: null,
        });
    });

    it('should keep a custom id on subdocuments without _id', ({ expect }) => {
        const child = new Schema({ id: String }, { _id: false });
        const schema = new Schema({ child });
        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeChildWithoutId', schema);
        const doc = new TestModel({ child: { id: 'external' } });

        expect(doc.toJSON().child).toStrictEqual({ id: 'external' });
    });

    it('should stringify bigint decimal getters and preserve structured getter results', ({ expect }) => {
        const schema = new Schema({
            balance: {
                get: (value: Types.Decimal128) => ({
                    amount: value.toString(),
                    currency: 'TWD',
                }),
                type: Schema.Types.Decimal128,
            },
            units: {
                get: (value: Types.Decimal128) => BigInt(value.toString()),
                type: Schema.Types.Decimal128,
            },
        });

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeDecimalGetters', schema);
        const doc = new TestModel({
            balance: '60.50',
            units: '9007199254740993',
        });

        expect(doc.toJSON({ getters: true })).toMatchObject({
            balance: {
                amount: '60.50',
                currency: 'TWD',
            },
            units: '9007199254740993',
        });
    });

    describe('discriminators', () => {
        const decimal = () => Types.Decimal128.fromString('1.5');
        const leafSchema = (options?: SchemaOptions) => new Schema(
            {
                amount: Schema.Types.Decimal128,
                secret: {
                    private: true,
                    type: String,
                },
            },
            options,
        );

        const leafValue = () => ({
            amount: decimal(),
            secret: 'hidden',
        });

        const expectNormalizedLeaf = (expect: ExpectStatic, value: NormalizedLeaf | undefined) => {
            expect(value).toMatchObject({ amount: '1.5' });
            expect(typeof value?.id).toBe('string');
            expect(value).not.toHaveProperty('_id');
            expect(value).not.toHaveProperty('secret');
        };

        it.for([
            {
                deferred: false,
                toJSON: undefined,
            },
            {
                deferred: false,
                toJSON: { virtuals: true },
            },
            {
                deferred: true,
                toJSON: { virtuals: true },
            },
        ])('should normalize child-only paths and subdocuments of discriminators (deferred=$deferred, toJSON=$toJSON)', ({ deferred, toJSON }, { expect }) => {
            const name = `NormalizeDiscriminatorChild${deferred}${!!toJSON}`;
            const childSchema = new Schema(
                {
                    amount: Schema.Types.Decimal128,
                    dictionary: {
                        of: leafSchema(),
                        type: Map,
                    },
                    items: [leafSchema()],
                    secret: {
                        private: true,
                        type: String,
                    },
                    single: leafSchema(),
                },
                toJSON && { toJSON },
            );

            const schema = new Schema({ name: String });
            schema.plugin(mongooseNormalizePlugin);
            if (deferred) schema.discriminator(name, childSchema);
            const BaseModel = model(`NormalizeDiscriminatorBase${deferred}${!!toJSON}`, schema);
            const ChildModel = deferred
                ? BaseModel.discriminators![name] as typeof BaseModel
                : BaseModel.discriminator(name, childSchema);

            const result = new ChildModel({
                ...leafValue(),
                dictionary: { first: leafValue() },
                items: [leafValue()],
                single: leafValue(),
            }).toJSON<NormalizedLeaf & {
                dictionary: Record<string, NormalizedLeaf>;
                items: NormalizedLeaf[];
                single: NormalizedLeaf;
            }>();

            expectNormalizedLeaf(expect, result);
            expectNormalizedLeaf(expect, result.dictionary.first);
            expectNormalizedLeaf(expect, result.items[0]);
            expectNormalizedLeaf(expect, result.single);
        });

        it.for([
            {
                order: 'after',
                toJSON: undefined,
            },
            {
                order: 'after',
                toJSON: { virtuals: true },
            },
            {
                order: 'before',
                toJSON: undefined,
            },
            {
                order: 'before',
                toJSON: { virtuals: true },
            },
        ])('should normalize embedded discriminators defined $order registration (toJSON=$toJSON)', ({ order, toJSON }, { expect }) => {
            const event = new Schema({ kind: String }, { discriminatorKey: 'kind' });
            const schema = new Schema({
                events: [event],
                single: event,
            });

            const addDiscriminators = () => {
                const options = toJSON && { toJSON };
                schema.path<Schema.Types.DocumentArray>('events').discriminator('paid', leafSchema(options));
                schema.path<Schema.Types.Subdocument>('single').discriminator('paid', leafSchema(options));
            };

            if (order === 'before') addDiscriminators();
            schema.plugin(mongooseNormalizePlugin);
            if (order === 'after') addDiscriminators();
            const TestModel = model(`NormalizeEmbeddedDiscriminator${order}${!!toJSON}`, schema);
            const result = new TestModel({
                events: [
                    {
                        kind: 'paid',
                        ...leafValue(),
                    },
                ],
                single: {
                    kind: 'paid',
                    ...leafValue(),
                },
            }).toJSON<{
                events: NormalizedLeaf[];
                single: NormalizedLeaf;
            }>();

            expectNormalizedLeaf(expect, result.events[0]);
            expectNormalizedLeaf(expect, result.single);
        });

        it.for([
            'deferred',
            'embedded',
            'runtime',
        ])('should keep inherited toJSON options for %s discriminators without their own', (kind, { expect }) => {
            const toJSON = {
                transform: (_doc: unknown, ret: UnknownRecord) => ({
                    ...ret,
                    transformed: true,
                }),
                virtuals: true,
            };

            const withVirtual = (schema: Schema) => {
                schema.virtual('label').get(() => 'virtual');
                return schema;
            };

            const name = `NormalizeInherited${kind}`;
            let result: NormalizedLeaf | undefined;
            if (kind === 'embedded') {
                const event = withVirtual(new Schema(
                    { kind: String },
                    {
                        discriminatorKey: 'kind',
                        toJSON,
                    },
                ));

                const schema = new Schema({ events: [event] });
                schema.plugin(mongooseNormalizePlugin);
                schema.path<Schema.Types.DocumentArray>('events').discriminator('paid', leafSchema());
                result = new (model(name, schema))({
                    events: [
                        {
                            kind: 'paid',
                            ...leafValue(),
                        },
                    ],
                }).toJSON<{ events: NormalizedLeaf[] }>().events[0];
            } else {
                const schema = withVirtual(new Schema({ name: String }, { toJSON }));
                schema.plugin(mongooseNormalizePlugin);
                if (kind === 'deferred') schema.discriminator(`${name}Child`, leafSchema());
                const BaseModel = model(name, schema);
                const ChildModel = kind === 'deferred'
                    ? BaseModel.discriminators![`${name}Child`] as typeof BaseModel
                    : BaseModel.discriminator(`${name}Child`, leafSchema());

                result = new ChildModel(leafValue()).toJSON<NormalizedLeaf>();
            }

            expectNormalizedLeaf(expect, result);
            expect(result).toMatchObject({
                label: 'virtual',
                transformed: true,
            });
        });

        it('should keep inline subdocuments of the base normalized after adding a discriminator with its own toJSON', ({ expect }) => {
            const leaf = {
                amount: Schema.Types.Decimal128,
                secret: {
                    private: true,
                    type: String,
                },
            };

            const schema = new Schema({
                items: [leaf],
                single: { type: leaf },
            });

            schema.plugin(mongooseNormalizePlugin);
            const BaseModel = model('NormalizeSharedInlineBase', schema);
            const ChildModel = BaseModel.discriminator(
                'NormalizeSharedInlineChild',
                new Schema({ extra: String }, { toJSON: { virtuals: true } }),
            );

            for (const TestModel of [
                BaseModel,
                ChildModel,
            ]) {
                const result = new TestModel({
                    items: [leafValue()],
                    single: leafValue(),
                }).toJSON<{
                    items: NormalizedLeaf[];
                    single: NormalizedLeaf;
                }>();

                expectNormalizedLeaf(expect, result.items[0]);
                expectNormalizedLeaf(expect, result.single);
            }
        });

        it('should lock toJSON options on the schema a discriminator model uses', ({ expect }) => {
            const schema = new Schema({ name: String });
            schema.plugin(mongooseNormalizePlugin);
            const ChildModel = model('NormalizeLockedBase', schema).discriminator('NormalizeLockedChild', leafSchema());

            expect(() => ChildModel.schema.set('toJSON', { virtuals: true })).toThrow('toJSON options cannot be changed');
        });
    });

    it('should normalize map subdocuments left hydrated by flattenMaps: false', ({ expect }) => {
        const schema = new Schema({
            dictionary: {
                of: new Schema({
                    secret: {
                        private: true,
                        type: String,
                    },
                }),
                type: Map,
            },
        });

        schema.plugin(mongooseNormalizePlugin);
        const TestModel = model('NormalizeUnflattenedMap', schema);
        const result = new TestModel({ dictionary: { first: { secret: 'hidden' } } }).toJSON({ flattenMaps: false });
        const serialized = JSON.parse(JSON.stringify(result.dictionary?.get('first'))) as NormalizedLeaf;

        expect(serialized).not.toHaveProperty('secret');
        expect(typeof serialized.id).toBe('string');
    });
});
