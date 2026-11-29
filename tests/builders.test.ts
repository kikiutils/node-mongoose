import { EnhancedDate } from '@kikiutils/shared/classes/enhanced-date';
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
import type { UnknownRecord } from 'type-fest';
import {
    afterEach,
    describe,
    it,
    vi,
} from 'vitest';

import { buildMongooseModel } from '../src/builders';
import type { BuildMongooseModelOptions } from '../src/builders';
import { addBeforeMongooseModelBuildHook } from '../src/options';
import * as s from '../src/schema-builders';
import type { BaseMongoosePaginateModel } from '../src/types';

let modelIndex = 0;
const removeHooks: Array<() => void> = [];

function build(
    definition: SchemaDefinition,
    options?: Omit<BuildMongooseModelOptions, 'connection'>,
    timestamps?: SchemaOptions['timestamps'],
) {
    const schema = new Schema<UnknownRecord, BaseMongoosePaginateModel<UnknownRecord>>(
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
        removeHooks.splice(0).forEach((removeHook) => removeHook());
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
    ])('should apply normalize=$normalize to JSON output', ({ expected, normalize }, { expect }) => {
        const TestModel = build({ name: String }, { plugins: { normalize } });
        const _id = new Types.ObjectId();
        const result = new TestModel({ _id }).toJSON();

        if (expected === 'raw') expect(result._id).toEqual(_id);
        else expect(result).toEqual({ [expected]: _id.toHexString() });
    });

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
    ])('should apply leanDecimal128ToString=$leanDecimal128ToString to lean queries', async ({ converted, leanDecimal128ToString }, { expect }) => {
        const TestModel = build(
            { amount: s.decimal128().setToStringGetter().optional() },
            { plugins: { leanDecimal128ToString } },
        );

        vi.spyOn(TestModel.collection, 'findOne')
            .mockImplementation(async () => ({ amount: Types.Decimal128.fromString('12.34') }));

        const result = await TestModel.findOne().lean();
        if (converted) expect(result?.amount).toBe('12.34');
        else expect(result?.amount).toBeInstanceOf(Types.Decimal128);
    });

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
    ])('should default timestamps only when the schema leaves them unset ($timestamps)', ({ expected, timestamps }, { expect }) => {
        const TestModel = build({ name: String }, undefined, timestamps);
        const timestampPaths = [
            'createdAt',
            'created',
            'updatedAt',
        ].filter((path) => TestModel.schema.path(path));

        expect(timestampPaths).toEqual(expected);
    });

    it('should register timestamp hooks once when the schema enables timestamps', async ({ expect }) => {
        const currentTime = vi.fn(() => new EnhancedDate());
        const TestModel = build({ name: String }, undefined, { currentTime });
        vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue({} as never);

        await TestModel.updateOne({}, { $set: { name: 'name' } });

        expect(currentTime).toHaveBeenCalledOnce();
    });

    it('should keep other hooks when a hook removes itself or a repeated registration is removed', ({ expect }) => {
        const calls: string[] = [];
        const hook = () => calls.push('shared');
        const removeSelf: Array<() => void> = [];
        removeSelf.push(addBeforeMongooseModelBuildHook(() => {
            calls.push('self');
            removeSelf[0]!();
        }));

        const removeFirstShared = addBeforeMongooseModelBuildHook(hook);
        removeHooks.push(addBeforeMongooseModelBuildHook(hook));
        removeFirstShared();
        removeFirstShared();
        build({ name: String });
        build({ name: String });

        expect(calls).toEqual([
            'self',
            'shared',
            'shared',
        ]);
    });

    it('should run before-build hooks in order, once per schema, and still normalize', ({ expect }) => {
        const calls: string[] = [];
        removeHooks.push(
            addBeforeMongooseModelBuildHook((schema) => {
                calls.push('first');
                schema.set('toJSON', { virtuals: true });
            }),
            addBeforeMongooseModelBuildHook(() => calls.push('second')),
        );

        const schema = new Schema<{ name?: string }, BaseMongoosePaginateModel<{ name?: string }>>(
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

        expect(calls).toEqual([
            'first',
            'second',
        ]);

        expect(doc.toJSON()).toEqual({
            id: doc._id.toHexString(),
            label: 'virtual',
            name: 'name',
        });
    });
});
