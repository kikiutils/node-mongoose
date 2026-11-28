import type { Types } from 'mongoose';
import type { SetFieldType } from 'type-fest';

import type { BaseMongooseDocType } from './';

export type BaseMongooseModelData<CreatedAtField extends boolean = true, UpdatedAtField extends boolean = true> =
  & (CreatedAtField extends true ? { createdAt: string } : unknown)
  & (UpdatedAtField extends true ? { updatedAt: string } : unknown)
  & { id: string };

/**
 * Converts data fields to document fields using the same `_id` rules as BaseMongooseDocType.
 */
export type DataToBaseMongooseDocType<
    T,
    ObjectIdFields extends keyof T = never,
    DateFields extends Exclude<keyof T, ObjectIdFields> = never,
    CreatedAtField extends boolean = true,
    UpdatedAtField extends boolean = true,
    IdField extends boolean = true,
> = BaseMongooseDocType<
    SetFieldType<SetFieldType<T, DateFields, Date>, ObjectIdFields, Types.ObjectId>,
    CreatedAtField,
    UpdatedAtField,
    IdField
>;
