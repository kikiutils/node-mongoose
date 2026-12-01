import { EnhancedDate } from '@kikiutils/shared/classes/enhanced-date';
import {
    connection,
    deleteModel,
    Schema,
} from 'mongoose';
import type {
    mongo,
    SchemaOptions,
} from 'mongoose';
import {
    afterEach,
    describe,
    it,
    vi,
} from 'vitest';

import { assertMongooseUpdateSuccess } from '../src/assertions';
import { buildMongooseModel } from '../src/builders';
import { MongooseUpdateConflictError } from '../src/errors/mongoose-update-conflict-error';
import type { BaseMongoosePaginateModel } from '../src/types';

interface TestDoc {
    name?: string;
}

let modelIndex = 0;

function createModel(timestamps?: SchemaOptions['timestamps']) {
    const schema = new Schema<TestDoc, BaseMongoosePaginateModel<TestDoc>>(
        { name: String },
        {
            autoCreate: false,
            autoIndex: false,
            bufferCommands: false,
            timestamps,
        },
    );

    return buildMongooseModel('assertions', `Assertions${modelIndex++}`, schema, { connection });
}

function updateResult(result: Partial<mongo.UpdateResult> = {}): mongo.UpdateResult {
    return {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
        upsertedCount: 0,
        upsertedId: null,
        ...result,
    };
}

describe('assertMongooseUpdateSuccess', () => {
    it('should pass when at least the expected number of documents was modified', async ({ expect }) => {
        await expect(assertMongooseUpdateSuccess(Promise.resolve(updateResult()))).resolves.toBeUndefined();
        await expect(assertMongooseUpdateSuccess(Promise.resolve(updateResult({ modifiedCount: 3 })), 2))
            .resolves
            .toBeUndefined();
    });

    it('should count an upserted document as modified', async ({ expect }) => {
        const result = updateResult({
            matchedCount: 0,
            modifiedCount: 0,
            upsertedCount: 1,
        });

        await expect(assertMongooseUpdateSuccess(Promise.resolve(result))).resolves.toBeUndefined();
    });

    it('should reject unacknowledged or insufficient updates', async ({ expect }) => {
        await expect(assertMongooseUpdateSuccess(Promise.resolve(updateResult({ acknowledged: false }))))
            .rejects
            .toThrow('Update was not acknowledged');

        await expect(assertMongooseUpdateSuccess(Promise.resolve(updateResult({ modifiedCount: 0 }))))
            .rejects
            .toThrow('Expected to modify at least 1 document(s), but modified 0');

        await expect(assertMongooseUpdateSuccess(Promise.resolve(updateResult()), 2))
            .rejects
            .toThrow('Expected to modify at least 2 document(s), but modified 1');
    });

    it.for([
        [
            0,
            RangeError,
        ],
        [
            -1,
            RangeError,
        ],
        [
            1.5,
            RangeError,
        ],
        [
            Number.NaN,
            RangeError,
        ],
        [
            Number.POSITIVE_INFINITY,
            RangeError,
        ],
        [
            Number.MAX_SAFE_INTEGER + 1,
            RangeError,
        ],
        [
            '1',
            TypeError,
        ],
        [
            1n,
            TypeError,
        ],
    ] as const)('should reject minModifiedCount=%s with %o before awaiting', async ([count, ErrorClass], { expect }) => {
        const then = vi.fn<(...args: unknown[]) => never>();
        await expect(assertMongooseUpdateSuccess({ then }, count as number)).rejects.toThrow(ErrorClass);
        expect(then).not.toHaveBeenCalled();
    });
});

describe('mongooseAssertionsPlugin', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        deleteModel(/^Assertions/);
    });

    it('should assert a single-document update with updateOne', async ({ expect }) => {
        const TestModel = createModel();
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());
        const updateMany = vi.spyOn(TestModel.collection, 'updateMany');

        await TestModel.assertUpdateOneSuccess({ name: 'a' }, { $set: { name: 'b' } });
        expect(updateOne).toHaveBeenCalledOnce();
        expect(updateOne.mock.calls[0]?.[0]).toEqual({ name: 'a' });
        expect(updateMany).not.toHaveBeenCalled();

        updateOne.mockResolvedValue(updateResult({ modifiedCount: 0 }));
        await expect(TestModel.assertUpdateOneSuccess({ name: 'a' }, { $set: { name: 'b' } }))
            .rejects
            .toThrow('but modified 0');
    });

    it('should update every match with updateMany, including the default minimum of one', async ({ expect }) => {
        const TestModel = createModel();
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne');
        const updateMany = vi.spyOn(TestModel.collection, 'updateMany')
            .mockResolvedValue(updateResult({ modifiedCount: 2 }));

        await TestModel.assertUpdateManySuccess({ name: 'a' }, { $set: { name: 'b' } });
        await TestModel.assertUpdateManySuccess({ name: 'a' }, { $set: { name: 'b' } }, null, 2);
        expect(updateMany).toHaveBeenCalledTimes(2);
        expect(updateMany.mock.calls.map(([filter]) => filter)).toEqual([
            { name: 'a' },
            { name: 'a' },
        ]);

        expect(updateOne).not.toHaveBeenCalled();

        await expect(TestModel.assertUpdateManySuccess({ name: 'a' }, { $set: { name: 'b' } }, null, 3))
            .rejects
            .toThrow('Expected to modify at least 3 document(s), but modified 2');
    });

    it('should reject an update that casts to empty without sending it', async ({ expect }) => {
        // With timestamps enabled the cast update always contains `updatedAt`, so it is never empty.
        const TestModel = createModel(false);
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne');

        await expect(TestModel.assertUpdateOneSuccess({}, { $set: { notInSchema: 1 } }))
            .rejects
            .toThrow('cast update is empty');

        expect(updateOne).not.toHaveBeenCalled();
    });

    it.for([
        {
            path: 'updatedAt',
            timestamps: undefined,
        },
        {
            path: 'updatedAt',
            timestamps: { createdAt: 'created' },
        },
        {
            path: 'modifiedAt',
            timestamps: { updatedAt: 'modifiedAt' },
        },
    ])('should update only while the $path timestamp is unchanged', async ({ path, timestamps }, { expect }) => {
        const TestModel = createModel(timestamps);
        const document = new TestModel({ name: 'a' });
        const updatedAt = '2026-01-01T00:00:00.000Z';
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());

        await expect(document.updateIfUnmodified(updatedAt, { $set: { name: 'b' } })).resolves.toBe(true);
        await expect(document.assertUpdateIfUnmodified(updatedAt, { $set: { name: 'b' } })).resolves.toBeUndefined();
        expect(updateOne.mock.calls[0]?.[0]).toEqual({
            _id: document._id,
            [path]: new EnhancedDate(updatedAt),
        });

        updateOne.mockResolvedValue(updateResult({
            matchedCount: 0,
            modifiedCount: 0,
        }));

        await expect(document.updateIfUnmodified(updatedAt, { $set: { name: 'b' } })).resolves.toBe(false);
        await expect(document.assertUpdateIfUnmodified(updatedAt, { $set: { name: 'b' } }))
            .rejects
            .toBeInstanceOf(MongooseUpdateConflictError);
    });

    it.for([
        { updatedAt: false },
        { updatedAt: '' },
    ])('should reject conditional updates on schemas without an updatedAt timestamp (%j)', async (timestamps, { expect }) => {
        const document = new (createModel(timestamps))({ name: 'a' });

        await expect(document.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } }))
            .rejects
            .toThrow('requires the schema to have an updatedAt timestamp');
    });

    it('should reject unacknowledged conditional updates', async ({ expect }) => {
        const TestModel = createModel();
        vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult({ acknowledged: false }));

        await expect(new TestModel({ name: 'a' }).updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } }))
            .rejects
            .toThrow('Update was not acknowledged');
    });

    it('should reject document updates when _id is projected out', async ({ expect }) => {
        const TestModel = createModel();
        vi.spyOn(TestModel.collection, 'findOne').mockResolvedValue({ name: 'a' });
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne');
        const document = await TestModel.findOne().select('-_id');

        await expect(document!.assertUpdateSuccess({ $set: { name: 'b' } }, { ignoreUndefined: true }))
            .rejects
            .toThrow('assertUpdateSuccess requires the document _id');

        await expect(document!.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } })).rejects.toThrow('requires the document _id');
        expect(updateOne).not.toHaveBeenCalled();
    });

    it('should run conditional updates in the document session unless one is given', async ({ expect }) => {
        const TestModel = createModel();
        const document = new TestModel({ name: 'a' });
        const documentSession = { id: 'document' } as unknown as mongo.ClientSession;
        const givenSession = { id: 'given' } as unknown as mongo.ClientSession;
        vi.spyOn(document, '$session').mockReturnValue(documentSession);
        const updateOne = vi.spyOn(TestModel, 'updateOne').mockResolvedValue(updateResult());

        await document.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } });
        await document.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } }, { session: givenSession });
        await document.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } }, { session: null });

        expect(updateOne.mock.calls.map(([, , options]) => options)).toEqual([
            { session: documentSession },
            { session: givenSession },
            { session: null },
        ]);
    });

    it('should leave the session to Mongoose when neither the document nor the options have one', async ({ expect }) => {
        const TestModel = createModel();
        const updateOne = vi.spyOn(TestModel, 'updateOne').mockResolvedValue(updateResult());

        await new TestModel({ name: 'a' }).updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } });

        expect(updateOne.mock.calls[0]?.[2]).toBeUndefined();
    });

    it('should update the document by its _id and reject unmodified updates', async ({ expect }) => {
        const TestModel = createModel();
        const document = new TestModel({ name: 'a' });
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());

        await document.assertUpdateSuccess({ $set: { name: 'b' } });
        expect(updateOne.mock.calls[0]?.[0]).toEqual({ _id: document._id });

        updateOne.mockResolvedValue(updateResult({ modifiedCount: 0 }));
        await expect(document.assertUpdateSuccess({ $set: { name: 'b' } })).rejects.toThrow('but modified 0');
    });

    it('should update a document with a numeric zero _id', async ({ expect }) => {
        type NumericIdDoc = TestDoc & { _id: number };
        const schema = new Schema<NumericIdDoc, BaseMongoosePaginateModel<NumericIdDoc>>({
            _id: Number,
            name: String,
        });

        const TestModel = buildMongooseModel('assertions', `Assertions${modelIndex++}`, schema, { connection });
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());
        await new TestModel({ _id: 0 }).assertUpdateSuccess({ $set: { name: 'b' } });
        expect(updateOne.mock.calls[0]?.[0]).toEqual({ _id: 0 });
    });
});
