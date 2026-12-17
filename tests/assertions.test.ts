import { EnhancedDate } from '@kikiutils/shared/classes/enhanced-date';
import {
    connection,
    deleteModel,
    mongo,
    Mongoose,
    Schema,
} from 'mongoose';
import type { SchemaOptions } from 'mongoose';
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

function createModel(timestamps?: SchemaOptions['timestamps'], modelConnection = connection) {
    const schema = new Schema<TestDoc, BaseMongoosePaginateModel<TestDoc>>(
        { name: String },
        {
            autoCreate: false,
            autoIndex: false,
            bufferCommands: false,
            ...timestamps === undefined ? {} : { timestamps },
        },
    );

    return buildMongooseModel('assertions', `Assertions${modelIndex++}`, schema, { connection: modelConnection });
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

afterEach(() => deleteModel(/^Assertions/));

describe('assertMongooseUpdateSuccess', () => {
    it.for([
        {
            minimum: undefined,
            result: updateResult(),
        },
        {
            minimum: 2,
            result: updateResult({
                matchedCount: 3,
                modifiedCount: 3,
            }),
        },
        {
            minimum: undefined,
            result: updateResult({
                matchedCount: 0,
                modifiedCount: 0,
                upsertedCount: 1,
                upsertedId: new mongo.ObjectId(),
            }),
        },
    ])('should accept modified=$result.modifiedCount and upserted=$result.upsertedCount (minimum=$minimum)', async ({ minimum, result }, { expect }) => {
        const TestModel = createModel();
        const updateMany = vi.spyOn(TestModel.collection, 'updateMany').mockResolvedValue(result);
        const query = TestModel.updateMany({ name: 'a' }, { $set: { name: 'b' } }, { upsert: true });

        await assertMongooseUpdateSuccess(query, minimum);
        expect(updateMany).toHaveBeenCalledOnce();
    });

    it.for([
        {
            expected: 'Update was not acknowledged',
            minimum: undefined,
            result: updateResult({ acknowledged: false }),
        },
        {
            expected: 'Expected to modify at least 1 document(s), but modified 0',
            minimum: undefined,
            result: updateResult({ modifiedCount: 0 }),
        },
        {
            expected: 'Expected to modify at least 2 document(s), but modified 1',
            minimum: 2,
            result: updateResult(),
        },
    ])('should reject the update with "$expected"', async (
        {
            expected,
            minimum,
            result,
        },
        { expect },
    ) => {
        await expect(assertMongooseUpdateSuccess(Promise.resolve(result), minimum)).rejects.toThrow(expected);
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
    ] as const)('should reject minModifiedCount=%s with %o before executing the update', async ([count, ErrorClass], { expect }) => {
        const TestModel = createModel();
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());
        const query = TestModel.updateOne({}, { $set: { name: 'b' } });
        await expect(assertMongooseUpdateSuccess(query, count as number)).rejects.toThrow(ErrorClass);
        expect(updateOne).not.toHaveBeenCalled();
    });
});

describe('mongooseAssertionsPlugin', () => {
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
            .mockResolvedValue(updateResult({
                matchedCount: 2,
                modifiedCount: 2,
            }));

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
            path: 'updatedAt',
            timestamps: { updatedAt: true },
        },
        {
            path: 'modifiedAt',
            timestamps: { updatedAt: 'modifiedAt' },
        },
    ])('should update only while $path is unchanged (timestamps=$timestamps)', async ({ path, timestamps }, { expect }) => {
        const TestModel = createModel(timestamps);
        const document = new TestModel({ name: 'a' });
        const updatedAt = '2026-01-01T00:00:00.000Z';
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());

        await expect(document.updateIfUnmodified(updatedAt, { $set: { name: 'b' } })).resolves.toBe(true);
        await document.assertUpdateIfUnmodified(updatedAt, { $set: { name: 'b' } });
        expect(updateOne).toHaveBeenCalledTimes(2);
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

    it('should accept a pipeline update only with updatePipeline', async ({ expect }) => {
        const TestModel = createModel(true);
        const document = new TestModel({ name: 'a' });
        const updatedAt = new EnhancedDate('2026-01-01T00:00:00.000Z');
        const pipeline = [{ $set: { name: 'b' } }];
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());

        await expect(document.updateIfUnmodified(updatedAt, pipeline)).rejects.toThrow('updatePipeline');
        await expect(document.assertUpdateIfUnmodified(updatedAt, pipeline)).rejects.toThrow('updatePipeline');
        expect(updateOne).not.toHaveBeenCalled();

        await expect(document.updateIfUnmodified(updatedAt, pipeline, { updatePipeline: true })).resolves.toBe(true);
        await document.assertUpdateIfUnmodified(updatedAt, pipeline, { updatePipeline: true });
        expect(updateOne).toHaveBeenCalledTimes(2);
        // Mongoose appends the `updatedAt` stage to the pipeline.
        const stages = updateOne.mock.calls[0]?.[1] as unknown[];
        expect(stages).toHaveLength(2);
        expect(stages[0]).toEqual(pipeline[0]);
    });

    it('should accept a timestamp match when a same-millisecond write changes nothing', async ({ expect }) => {
        const updatedAt = new EnhancedDate('2026-01-01T00:00:00.000Z');
        const TestModel = createModel({ currentTime: () => updatedAt });
        const document = new TestModel({ name: 'a' });
        vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult({ modifiedCount: 0 }));

        await expect(document.updateIfUnmodified(updatedAt, { $set: { name: 'a' } })).resolves.toBe(true);
    });

    it.for([
        false,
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
        await using client = new mongo.MongoClient('mongodb://localhost');
        await using documentSession = client.startSession();
        await using givenSession = client.startSession();
        document.$session(documentSession);
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());

        await document.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } });
        await document.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } }, { session: givenSession });
        await document.updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } }, { session: null });

        expect(updateOne.mock.calls[0]?.[2]?.session).toBe(documentSession);
        expect(updateOne.mock.calls[1]?.[2]?.session).toBe(givenSession);
        expect(updateOne.mock.calls[2]?.[2]?.session).toBeNull();
    });

    it('should inherit the ambient transaction when neither the document nor the options have a session', async ({ expect }) => {
        await using client = new mongo.MongoClient('mongodb://localhost');
        const db = new Mongoose({ transactionAsyncLocalStorage: true }).connection;
        vi.spyOn(db, 'startSession').mockImplementation(async () => client.startSession());
        const TestModel = createModel(undefined, db);
        const updateOne = vi.spyOn(TestModel.collection, 'updateOne').mockResolvedValue(updateResult());

        await db.transaction(async (session) => {
            await new TestModel({ name: 'a' }).updateIfUnmodified(new EnhancedDate(), { $set: { name: 'b' } });
            expect(updateOne.mock.calls[0]?.[2]?.session).toBe(session);
        });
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
