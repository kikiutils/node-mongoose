import { Types } from 'mongoose';

export type MongooseDocumentId<T> = T extends string | Types.ObjectId ? T : T extends { _id: infer Id } ? Id : never;

export function getMongooseDocumentId<T extends string | Types.ObjectId | { _id: unknown }>(
    value: T,
): MongooseDocumentId<T> {
    const input: string | Types.ObjectId | { _id: unknown } = value;
    // `_bsontype` also recognizes ObjectIds created by another copy of the bson package.
    if (typeof input === 'string' || input instanceof Types.ObjectId || ('_bsontype' in input && input._bsontype === 'ObjectId')) return input as never;
    return input._id as never;
}
