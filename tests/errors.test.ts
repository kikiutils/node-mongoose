import {
    mongo,
    Mongoose,
    Schema,
} from 'mongoose';
import {
    describe,
    expectTypeOf,
    it,
} from 'vitest';

import { isMongooseDuplicateKeyError } from '../src/errors/duplicate-key';

describe('isMongooseDuplicateKeyError', () => {
    it.for([
        {
            error: new mongo.MongoServerError({
                code: 11000,
                message: 'E11000 duplicate key error',
            }),
            expected: true,
        },
        {
            error: new mongo.MongoServerError({
                code: 112,
                message: 'WriteConflict',
            }),
            expected: false,
        },
        {
            error: Object.assign(new Error('E11000 duplicate key error'), { code: 11000 }),
            expected: false,
        },
    ])('should return $expected for $error.message', ({ error, expected }, { expect }) => {
        expect(isMongooseDuplicateKeyError(error)).toBe(expected);
    });

    it.for([
        {
            code: 121,
            expected: true,
            writeErrors: [
                { code: 121 },
                { code: 11000 },
            ],
        },
        {
            code: 121,
            expected: true,
            writeErrors: { code: 11000 },
        },
        {
            code: 121,
            expected: false,
            writeErrors: [{ code: 121 }],
        },
        {
            code: 11000,
            expected: true,
            writeErrors: [],
        },
    ])('should detect duplicate keys in a bulk write with code $code and write errors $writeErrors', async (
        {
            code,
            expected,
            writeErrors,
        },
        { expect },
    ) => {
        const result = await new Mongoose().model('Bulk', new Schema()).bulkWrite([]);
        const error = new mongo.MongoBulkWriteError(
            new mongo.MongoServerError({
                code,
                writeErrors,
            }),
            result,
        );

        expect(isMongooseDuplicateKeyError(error)).toBe(expected);
    });

    it('should preserve the outer error code and keep non-duplicate errors in the false branch', () => {
        const code = (error: unknown) => isMongooseDuplicateKeyError(error) ? error.code : undefined;
        expectTypeOf(code).returns.toEqualTypeOf<mongo.MongoServerError['code']>();
        const check = (error: mongo.MongoServerError) => isMongooseDuplicateKeyError(error) ? undefined : error;
        expectTypeOf(check).returns.toEqualTypeOf<mongo.MongoServerError | undefined>();
        const checkBulk = (error: mongo.MongoBulkWriteError) => isMongooseDuplicateKeyError(error) ? undefined : error;
        expectTypeOf(checkBulk).returns.toEqualTypeOf<mongo.MongoBulkWriteError | undefined>();
    });
});
