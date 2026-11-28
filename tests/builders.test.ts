import {
    connection,
    deleteModel,
    Schema,
    Types,
} from 'mongoose';
import type {
    SchemaDefinition,
    SchemaOptions,
} from 'mongoose';
import {
    afterEach,
    describe,
    it,
    vi,
} from 'vitest';

import { buildMongooseModel } from '../src/builders';
import type { BuildMongooseModelOptions } from '../src/builders';
import { setCustomMongooseOptions } from '../src/options';
import { decimal128SchemaBuilder } from '../src/schema-builders/decimal128';
import type { BaseMongoosePaginateModel } from '../src/types';

let modelIndex = 0;

function build(
    definition: SchemaDefinition,
    options?: Omit<BuildMongooseModelOptions, 'connection'>,
    timestamps?: SchemaOptions['timestamps'],
) {
    const schema = new Schema<any, BaseMongoosePaginateModel<any>>(
        definition,
        {
            autoCreate: false,
            autoIndex: false,
            bufferCommands: false,
            timestamps,
        },
    );

    return buildMongooseModel(
        'builders',
        `Builders${modelIndex++}`,
        schema,
        {
            ...options,
            connection,
        },
    );
}

describe('buildMongooseModel', () => {
    afterEach(() => {
        setCustomMongooseOptions('beforeModelBuild', undefined);
        vi.restoreAllMocks();
        deleteModel(/^Builders/);
    });

    it.for([
        {
            expected: 'id',
            normalize: undefined,
        },
        {
            expected: 'id',
            normalize: true,
        },
        {
            expected: 'raw',
            normalize: false,
        },
    ])(
        'should apply normalize=$normalize to JSON output',
        ({ expected, normalize }, { expect }) => {
            const TestModel = build({ name: String }, { plugins: { normalize } });
            const _id = new Types.ObjectId();
            const result = new TestModel({ _id }).toJSON();

            if (expected === 'raw') expect(result._id).toEqual(_id);
            else expect(result).toEqual({ [expected]: _id.toHexString() });
        },
    );

    it.for([
        {
            converted: true,
            leanDecimal128ToString: undefined,
        },
        {
            converted: true,
            leanDecimal128ToString: true,
        },
        {
            converted: false,
            leanDecimal128ToString: false,
        },
        {
            converted: false,
            leanDecimal128ToString: { enabledByDefault: false },
        },
    ])(
        'should apply leanDecimal128ToString=$leanDecimal128ToString to lean queries',
        async ({ converted, leanDecimal128ToString }, { expect }) => {
            const TestModel = build(
                { amount: decimal128SchemaBuilder().setToStringGetter.nonRequired },
                { plugins: { leanDecimal128ToString } },
            );

            vi.spyOn(TestModel.collection, 'findOne')
                .mockImplementation(async () => ({ amount: Types.Decimal128.fromString('12.34') }));

            const result = await TestModel.findOne().lean();
            if (converted) expect(result?.amount).toBe('12.34');
            else expect(result?.amount).toBeInstanceOf(Types.Decimal128);
        },
    );

    it.for([
        {
            expected: [
                'createdAt',
                'updatedAt',
            ],
            timestamps: undefined,
        },
        {
            expected: [],
            timestamps: false,
        },
        {
            expected: ['created'],
            timestamps: {
                createdAt: 'created',
                updatedAt: false,
            },
        },
    ])(
        'should default timestamps only when the schema leaves them unset ($timestamps)',
        ({ expected, timestamps }, { expect }) => {
            const TestModel = build({ name: String }, undefined, timestamps);
            const timestampPaths = [
                'createdAt',
                'created',
                'updatedAt',
            ].filter((path) => TestModel.schema.path(path));

            expect(timestampPaths).toEqual(expected);
        },
    );

    it('should register timestamp hooks once when the schema enables timestamps', async ({ expect }) => {
        const currentTime = vi.fn(() => new Date());
        const TestModel = build({ name: String }, undefined, { currentTime });
        vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue({} as never);

        await TestModel.updateOne({}, { $set: { name: 'name' } });

        expect(currentTime).toHaveBeenCalledOnce();
    });

    it('should apply beforeModelBuild toJSON options once per schema and still normalize', ({ expect }) => {
        let beforeModelBuildCalls = 0;
        setCustomMongooseOptions(
            'beforeModelBuild',
            (schema) => {
                beforeModelBuildCalls++;
                schema.set('toJSON', { virtuals: true });
            },
        );

        const schema = new Schema<any, BaseMongoosePaginateModel<any>>(
            { name: String },
            {
                autoCreate: false,
                autoIndex: false,
            },
        );

        schema.virtual('label').get(() => 'virtual');
        const TestModel = buildMongooseModel('builders', `Builders${modelIndex++}`, schema, { connection });
        buildMongooseModel('builders', `Builders${modelIndex++}`, schema, { connection });
        const doc = new TestModel({ name: 'name' });

        expect(beforeModelBuildCalls).toBe(1);
        expect(doc.toJSON()).toEqual({
            id: doc._id.toHexString(),
            label: 'virtual',
            name: 'name',
        });
    });
});
