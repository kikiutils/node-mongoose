import type { mongo } from 'mongoose';

/**
 * Matched documents whose values were already equal to the update do not count as modified.
 */
export async function assertMongooseUpdateSuccess(
    update: PromiseLike<mongo.UpdateResult<any>>,
    minModifiedCount = 1,
) {
    if (typeof minModifiedCount !== 'number') throw new TypeError('minModifiedCount must be a number');
    if (!Number.isSafeInteger(minModifiedCount) || minModifiedCount < 1) {
        throw new RangeError('minModifiedCount must be a positive safe integer');
    }

    const updateResult = await update;
    if (!updateResult.acknowledged) {
        throw new Error('Update was not acknowledged (Mongoose also reports this when the cast update is empty)');
    }

    const modifiedCount = updateResult.modifiedCount + updateResult.upsertedCount;
    if (modifiedCount < minModifiedCount) {
        throw new Error(`Expected to modify at least ${minModifiedCount} document(s), but modified ${modifiedCount}`);
    }
}
