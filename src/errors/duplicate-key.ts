import castArray from 'es-toolkit/compat/castArray';
import { mongo } from 'mongoose';
import type { Tagged } from 'type-fest';

// Tag only matching bulk errors so TypeScript keeps other bulk errors in the false branch.
type DuplicateKeyError = (mongo.MongoServerError & { code: 11000 }) | Tagged<mongo.MongoBulkWriteError, 'duplicateKey'>;

/**
 * A bulk error carries the first write error's code even when a later write failed with a duplicate key.
 */
export function isMongooseDuplicateKeyError(error: unknown): error is DuplicateKeyError {
    if (error instanceof mongo.MongoBulkWriteError && castArray(error.writeErrors).some((writeError) => writeError?.code === 11000)) return true;

    return error instanceof mongo.MongoServerError && error.code === 11000;
}
