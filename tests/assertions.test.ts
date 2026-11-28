import {
    connection,
    deleteModel,
    Schema,
} from 'mongoose';
import type { mongo } from 'mongoose';
import {
    afterEach,
    describe,
    it,
    vi,
} from 'vitest';

import { assertMongooseUpdateSuccess } from '../src/assertions';
import { buildMongooseModel } from '../src/builders';
import type { BaseMongoosePaginateModel } from '../src/types';

interface TestDoc {
    name?: string;
}

let modelIndex = 0;

function createModel(timestamps?: false) {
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
        0,
        -1,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
    ])(
        'should reject minModifiedCount=%s with RangeError before awaiting',
        async (count, { expect }) => {
            const then = vi.fn();
            await expect(assertMongooseUpdateSuccess({ then }, count)).rejects.toThrow(RangeError);
            expect(then).not.toHaveBeenCalled();
        },
    );

    it('should reject a non-number minModifiedCount with TypeError', async ({ expect }) => {
        await expect(assertMongooseUpdateSuccess(Promise.resolve(updateResult()), '1' as any))
            .rejects
            .toThrow(TypeError);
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

        await expect(TestModel.assertUpdateOneSuccess({}, { $set: { notInSchema: 1 } } as any))
            .rejects
            .toThrow('cast update is empty');

        expect(updateOne).not.toHaveBeenCalled();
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
});
