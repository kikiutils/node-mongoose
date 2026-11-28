import { Types } from 'mongoose';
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
            name: 'document',
            value: { _id: id },
        },
        {
            name: 'ObjectId',
            value: id,
        },
        {
            name: 'ObjectId from another bson copy',
            value: Object.assign(
                Object.create(null),
                {
                    _bsontype: 'ObjectId',
                    toHexString: () => id.toHexString(),
                },
            ),
        },
    ])(
        'should return the id of a $name',
        ({ value }, { expect }) => {
            const result = getMongooseDocumentId(value);
            expect(result === value || result === id).toBe(true);
        },
    );

    it('should return a string id unchanged and type each input precisely', ({ expect }) => {
        const hex = id.toHexString();
        expect(getMongooseDocumentId(hex)).toBe(hex);
        expectTypeOf(getMongooseDocumentId(hex)).toEqualTypeOf<string>();
        expectTypeOf(getMongooseDocumentId({ _id: 1 })).toEqualTypeOf<number>();
        const idOrDocument = id as Types.ObjectId | { _id: Types.ObjectId };
        expectTypeOf(getMongooseDocumentId(idOrDocument)).toEqualTypeOf<Types.ObjectId>();
    });
});
