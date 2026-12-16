import {
    deleteModel,
    model,
    Schema,
    Types,
} from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import {
    afterEach,
    describe,
    it,
    vi,
} from 'vitest';

import { mongooseLeanDecimal128ToStringPlugin } from '../../src/plugins/lean-decimal128-to-string';
import * as s from '../../src/schema-builders';

let modelIndex = 0;
const decimal = (value = '12.34') => Types.Decimal128.fromString(value);
const marked = () => s.decimal128().setToStringGetter().optional();

function createModel(schema: Schema) {
    schema.set('bufferCommands', false);
    schema.set('autoCreate', false);
    schema.set('autoIndex', false);
    return model(`LeanDecimal${modelIndex++}`, schema);
}

function mockFind(TestModel: Pick<ReturnType<typeof createModel>, 'collection'>, results: Array<Record<string, any>>) {
    let index = 0;
    const cursor = {
        close: vi.fn(async () => undefined),
        next: vi.fn(async () => results[index++] ?? null),
        toArray: vi.fn(async () => results),
    };

    vi.spyOn(TestModel.collection, 'find').mockReturnValue(cursor as never);
}

describe('mongooseLeanDecimal128ToStringPlugin', () => {
    afterEach(() => deleteModel(/^LeanDecimal/));

    it('should convert only marked paths without running getters', async ({ expect }) => {
        const getterInputs: string[] = [];
        const schema = new Schema({
            amount: marked(),
            raw: Schema.Types.Decimal128,
            text: {
                get(value: string) {
                    getterInputs.push(value);
                    return `getter:${value}`;
                },
                type: String,
            },
        });

        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        const raw = decimal();
        vi.spyOn(TestModel.collection, 'findOne').mockResolvedValue({
            amount: decimal(),
            raw,
            text: 'original',
        });

        const result = await TestModel.findOne().lean();
        expect(result).toMatchObject({
            amount: '12.34',
            raw,
            text: 'original',
        });

        expect(getterInputs).toEqual([]);
    });

    it('should handle nested schemas, dotted paths, arrays, maps and nullish/projected values', async ({ expect }) => {
        const child = new Schema({ amount: marked() }, { _id: false });
        const schema = new Schema({
            amount: marked(),
            child,
            children: [child],
            dictionary: {
                of: marked(),
                type: Map,
            },
            mapChildren: {
                of: child,
                type: Map,
            },
            matrix: [[marked()]],
            missing: marked(),
            nested: { amount: marked() },
            nullAmount: marked(),
            undefinedAmount: marked(),
            values: [marked()],
        });

        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        const value = {
            amount: 'already a string',
            child: { amount: decimal() },
            children: [
                { amount: decimal() },
                null,
                {},
            ],
            dictionary: {
                first: decimal(),
                missing: null,
            },
            mapChildren: new Map([
                [
                    'first',
                    { amount: decimal() },
                ],
            ]),
            matrix: [[decimal()]],
            nested: { amount: decimal() },
            nullAmount: null,
            undefinedAmount: undefined,
            values: [
                decimal(),
                null,
                undefined,
                'string',
            ],
        };

        vi.spyOn(TestModel.collection, 'findOne').mockResolvedValue(value);
        const result = await TestModel.findOne().select('-missing').lean<{
            children?: unknown[];
            mapChildren?: Map<string, { amount?: unknown }>;
        }>();

        expect(result).toMatchObject({
            amount: 'already a string',
            child: { amount: '12.34' },
            children: [
                { amount: '12.34' },
                null,
                {},
            ],
            dictionary: {
                first: '12.34',
                missing: null,
            },
            matrix: [['12.34']],
            nested: { amount: '12.34' },
            nullAmount: null,
            undefinedAmount: undefined,
            values: [
                '12.34',
                null,
                undefined,
                'string',
            ],
        });

        expect(result?.mapChildren?.get('first')?.amount).toBe('12.34');
        expect(result).not.toHaveProperty('missing');
        expect(result?.children?.[2]).not.toHaveProperty('amount');
    });

    it('should convert a dotted path in documents that stored its parent as an array', async ({ expect }) => {
        const schema = new Schema({ price: { amount: marked() } });
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        vi.spyOn(TestModel.collection, 'findOne').mockResolvedValue({
            price: [
                null,
                {},
                { amount: decimal() },
            ],
        });

        expect(await TestModel.findOne().lean()).toEqual({
            price: [
                null,
                {},
                { amount: '12.34' },
            ],
        });
    });

    it('should preserve holes in a sparse array produced by a query transform', async ({ expect }) => {
        const schema = new Schema({ amounts: [marked()] });
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        vi.spyOn(TestModel.collection, 'findOne').mockResolvedValue({ amounts: [decimal()] });

        const result = await TestModel.findOne().lean<{ amounts: Types.Decimal128[] }>().orFail().transform((doc) => {
            const amounts: unknown[] = [];
            amounts[1] = doc.amounts[0];
            return { amounts };
        });

        expect(result.amounts).not.toHaveProperty('0');
        expect(result.amounts[1]).toBe('12.34');
    });

    it('should support find results and streaming cursors', async ({ expect }) => {
        const schema = new Schema({ amount: marked() });
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        mockFind(
            TestModel,
            [
                { amount: decimal() },
                { amount: decimal('1E-8') },
            ],
        );

        expect(await TestModel.find().lean()).toMatchObject([
            { amount: '12.34' },
            { amount: '0.00000001' },
        ]);

        vi.restoreAllMocks();
        mockFind(
            TestModel,
            [
                { amount: decimal() },
                { amount: decimal('0') },
            ],
        );

        const results = [];
        for await (const value of TestModel.find().lean().cursor()) results.push(value);
        expect(results).toMatchObject([
            { amount: '12.34' },
            { amount: '0' },
        ]);
    });

    it('should allow defaults and query overrides without converting hydrated documents', async ({ expect }) => {
        const schema = new Schema({ amount: marked() });
        schema.plugin(mongooseLeanDecimal128ToStringPlugin, { enabledByDefault: false });
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        vi.spyOn(TestModel.collection, 'findOne').mockImplementation(async () => ({ amount: decimal() }));
        expect((await TestModel.findOne().lean())?.amount).toBeInstanceOf(Types.Decimal128);
        expect((await TestModel.findOne().lean({ decimal128ToString: true }))?.amount).toBe('12.34');
        const disabled = await TestModel.findOne().lean({ decimal128ToString: false });
        expect(disabled?.amount).toBeInstanceOf(Types.Decimal128);
        const document = await TestModel.findOne();
        expect(document?.amount).toBe('12.34');
        expect(document?.get('amount', null, { getters: false })).toBeInstanceOf(Types.Decimal128);
    });

    it('should convert discriminator-only paths when the discriminator key is projected out', async ({ expect }) => {
        const schema = new Schema({});
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const BaseModel = createModel(schema);
        const ChildModel = BaseModel.discriminator(`LeanDecimal${modelIndex++}`, new Schema({ amount: marked() }));

        vi.spyOn(ChildModel.collection, 'findOne').mockResolvedValue({ amount: decimal() });
        const result = await ChildModel.findOne().select('-__t').lean();
        expect(result).toMatchObject({ amount: '12.34' });
        expect(result).not.toHaveProperty('__t');
        mockFind(ChildModel, [{ amount: decimal() }]);
        expect(await ChildModel.find().select('-__t').lean()).toMatchObject([{ amount: '12.34' }]);
    });

    it('should convert discriminator-only paths in base model results by discriminator key', async ({ expect }) => {
        const schema = new Schema({});
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const BaseModel = createModel(schema);
        const childName = `LeanDecimal${modelIndex++}`;
        BaseModel.discriminator(childName, new Schema({ amount: marked() }));
        vi.spyOn(BaseModel.collection, 'findOne').mockResolvedValue({
            __t: childName,
            amount: decimal(),
        });

        mockFind(
            BaseModel,
            [
                {
                    __t: childName,
                    amount: decimal(),
                },
                { amount: decimal() },
            ],
        );

        expect((await BaseModel.findOne().lean())?.amount).toBe('12.34');
        const results = await BaseModel.find().lean<Array<Record<string, any>>>();
        expect(results[0]?.amount).toBe('12.34');
        expect(results[1]?.amount).toBeInstanceOf(Types.Decimal128);
    });

    it('should preserve missing query results', async ({ expect }) => {
        const schema = new Schema({ amount: marked() });
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        vi.spyOn(TestModel.collection, 'findOne').mockResolvedValue(null);
        expect(await TestModel.findOne().lean()).toBeNull();
    });

    it.for([
        'findOneAndUpdate',
        'findOneAndReplace',
        'findOneAndDelete',
    ] as const)('should convert %s metadata results without touching metadata', async (operation, { expect }) => {
        const schema = new Schema({ amount: marked() });
        schema.plugin(mongooseLeanDecimal128ToStringPlugin);
        const TestModel = createModel(schema);
        vi.spyOn(TestModel.collection, operation).mockResolvedValue({
            ok: 1,
            value: { amount: decimal() },
        } as never);

        const query = operation === 'findOneAndDelete'
            ? TestModel.findOneAndDelete({})
            : operation === 'findOneAndReplace'
                ? TestModel.findOneAndReplace({}, { amount: '12.34' })
                : TestModel.findOneAndUpdate({}, { $set: { amount: '12.34' } });

        expect(await query.setOptions({ includeResultMetadata: true }).lean()).toMatchObject({
            ok: 1,
            value: { amount: '12.34' },
        });
    });

    describe.each([
        true,
        false,
    ])(
        'plugin registration order (ownFirst=%s)',
        (ownFirst) => {
            it('should coexist on nested fields and cursors', async ({ expect }) => {
                const child = new Schema({ amount: marked() }, { _id: false });
                const schema = new Schema({
                    child,
                    children: [child],
                    values: [marked()],
                });

                if (ownFirst) schema.plugin(mongooseLeanDecimal128ToStringPlugin);
                schema.plugin(mongooseLeanGetters);
                if (!ownFirst) schema.plugin(mongooseLeanDecimal128ToStringPlugin);
                const TestModel = createModel(schema);
                const value = () => ({
                    child: { amount: decimal() },
                    children: [{ amount: decimal() }],
                    values: [decimal()],
                });

                const expected = {
                    child: { amount: '12.34' },
                    children: [{ amount: '12.34' }],
                    values: ['12.34'],
                };

                vi.spyOn(TestModel.collection, 'findOne').mockImplementation(async () => value());
                expect(await TestModel.findOne().lean({ getters: true })).toMatchObject(expected);
                mockFind(TestModel, [value()]);
                const result = [];
                for await (const item of TestModel.find().lean({ getters: true }).cursor()) result.push(item);
                expect(result).toMatchObject([expected]);
            });

            it.for([
                {
                    converted: true,
                    getters: true,
                },
                {
                    converted: true,
                    getters: false,
                },
                {
                    converted: true,
                    decimal128ToString: false,
                    getters: true,
                },
                {
                    converted: false,
                    decimal128ToString: false,
                    getters: false,
                },
            ])('should apply lean options (decimal128ToString=$decimal128ToString, getters=$getters)', async (
                { converted, ...options },
                { expect },
            ) => {
                const schema = new Schema({ amount: marked() });
                if (ownFirst) schema.plugin(mongooseLeanDecimal128ToStringPlugin);
                schema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
                if (!ownFirst) schema.plugin(mongooseLeanDecimal128ToStringPlugin);
                const TestModel = createModel(schema);
                vi.spyOn(TestModel.collection, 'findOne').mockImplementation(
                    async () => ({ amount: decimal() }),
                );

                const one = await TestModel.findOne().lean(options);
                mockFind(TestModel, [{ amount: decimal() }]);
                const many = await TestModel.find().lean(options);
                for (const value of [
                    one?.amount,
                    many[0]?.amount,
                ]) {
                    if (converted) expect(value).toBe('12.34');
                    else expect(value).toBeInstanceOf(Types.Decimal128);
                }
            });
        },
    );
});
