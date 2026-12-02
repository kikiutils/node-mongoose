import { createRequire } from 'node:module';

import { Types } from 'mongoose';
import type { mongo } from 'mongoose';
import {
    describe,
    expectTypeOf,
    it,
} from 'vitest';

import { getMongooseDocumentId } from '../src/documents';

describe('getMongooseDocumentId', () => {
    const id = new Types.ObjectId();

    it.for([
        {
            expected: id,
            name: 'document',
            value: { _id: id },
        },
        {
            expected: id,
            name: 'ObjectId',
            value: id,
        },
        {
            expected: id.toHexString(),
            name: 'string',
            value: id.toHexString(),
        },
    ])('should return the id of a $name', ({ expected, value }, { expect }) => {
        expect(getMongooseDocumentId(value)).toBe(expected);
    });

    it('should recognize an ObjectId from a separate BSON module instance', ({ expect }) => {
        const driver = createRequire(import.meta.resolve('mongoose')).resolve('mongodb');
        const require = createRequire(driver);
        const bson = require.resolve('bson');
        const cached = require.cache[bson];
        delete require.cache[bson];
        try {
            const { ObjectId } = require(bson) as typeof mongo.BSON;
            const foreignId = new ObjectId();
            expect(foreignId).not.toBeInstanceOf(Types.ObjectId);
            expect(getMongooseDocumentId(foreignId)).toBe(foreignId);
        } finally {
            require.cache[bson] = cached;
        }
    });

    it('should infer the id type from strings, documents and unions', () => {
        expectTypeOf(getMongooseDocumentId(id.toHexString())).toEqualTypeOf<string>();
        expectTypeOf(getMongooseDocumentId({ _id: 1 })).toEqualTypeOf<number>();
        const idOrDocument = id as Types.ObjectId | { _id: Types.ObjectId };
        expectTypeOf(getMongooseDocumentId(idOrDocument)).toEqualTypeOf<Types.ObjectId>();
    });
});
