import type { Types } from 'mongoose';

import type { BaseMongooseDocType } from './';

export type BaseMongooseModelData<CreatedAtField extends boolean = true, UpdatedAtField extends boolean = true> =
  & (CreatedAtField extends true ? { createdAt: string } : unknown)
  & (UpdatedAtField extends true ? { updatedAt: string } : unknown)
  & { id: string };

export type DataToBaseMongooseDocType<
    T,
    ObjectIdFields extends keyof T = never,
    DateFields extends Exclude<keyof T, ObjectIdFields> = never,
    CreatedAtField extends boolean = 'createdAt' extends keyof T ? true : false,
    UpdatedAtField extends boolean = 'updatedAt' extends keyof T ? true : false,
    IdField extends boolean = true,
> = BaseMongooseDocType<
    SetFieldTypeKeepingUndefined<SetFieldTypeKeepingUndefined<T, DateFields, Date>, ObjectIdFields, Types.ObjectId>,
    CreatedAtField,
    UpdatedAtField,
    IdField
>;

// type-fest `SetFieldType` replaces the whole field type, dropping an explicit `undefined` that callers under `exactOptionalPropertyTypes` rely on to pass optional values through.
type SetFieldTypeKeepingUndefined<T, Keys extends keyof T, NewType> = T extends unknown
    ? { [K in keyof T]: K extends Keys ? Extract<T[K], undefined> | NewType : T[K] }
    : never;
