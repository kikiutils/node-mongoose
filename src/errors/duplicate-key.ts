import { mongo } from 'mongoose';

/**
 * Also matches a bulk write error, e.g. from an unordered `insertMany`, when any of its write errors is a duplicate
 * key; the driver sets only the first write error's code on the error itself.
 */
export function isMongooseDuplicateKeyError(error: unknown): error is mongo.MongoServerError & { code: 11000 } {
    if (error instanceof mongo.MongoBulkWriteError) {
        // `Array.isArray` narrows the readonly array to `any[]`.
        const writeErrors: ReadonlyArray<mongo.WriteError | undefined> = Array.isArray(error.writeErrors) ? error.writeErrors : [error.writeErrors];
        if (writeErrors.some((writeError) => writeError?.code === 11000)) return true;
    }

    return error instanceof mongo.MongoServerError && error.code === 11000;
}
