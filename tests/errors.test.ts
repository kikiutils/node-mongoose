import { mongo } from 'mongoose';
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
        {
            error: Object.setPrototypeOf(
                {
                    code: 121,
                    message: 'unordered insertMany with a later duplicate key',
                    writeErrors: [
                        { code: 121 },
                        { code: 11000 },
                    ],
                },
                mongo.MongoBulkWriteError.prototype,
            ),
            expected: true,
        },
    ])(
        'should return $expected for $error.message',
        ({ error, expected }, { expect }) => {
            expect(isMongooseDuplicateKeyError(error)).toBe(expected);
        },
    );

    it('should keep other server errors in the false branch', () => {
        const check = (error: mongo.MongoServerError) => isMongooseDuplicateKeyError(error) ? undefined : error;
        expectTypeOf(check).returns.toEqualTypeOf<mongo.MongoServerError | undefined>();
    });
});
