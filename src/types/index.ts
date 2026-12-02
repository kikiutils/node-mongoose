import type {
    HydratedDocument,
    Model,
    QueryWithHelpers,
    Require_id,
    Types,
} from 'mongoose';

import type {
    MongooseAssertionsDocumentMethods,
    MongooseAssertionsModelStatics,
} from '../plugins/assertions';

import type { PaginateModel } from './paginate';

/**
 * Mongoose model parameters are invariant. Assign to `BaseMongoosePaginateModel<unknown>` for typed query results.
 */
// eslint-disable-next-line ts/no-explicit-any -- See above.
export type AnyBaseMongoosePaginateModel = BaseMongoosePaginateModel<any, any, any>;

/**
 * Assign to `Model<unknown>` for typed query results.
 */
// eslint-disable-next-line ts/no-explicit-any -- See `AnyBaseMongoosePaginateModel`.
export type AnyMongooseModel = Model<any, any, any, any, any, any, any>;

export type BaseMongooseDocType<
    T,
    CreatedAtField extends boolean = true,
    UpdatedAtField extends boolean = true,
    IdField extends boolean = true,
> =
  & (CreatedAtField extends true ? { createdAt: Date } : unknown)
  & (
    IdField extends true
        ? Require_id<Omit<T, 'createdAt' | 'id' | 'updatedAt'>>
        : Omit<T, '_id' | 'createdAt' | 'id' | 'updatedAt'>
  )
  & (UpdatedAtField extends true ? { updatedAt: Date } : unknown);

export type BaseMongooseHydratedDocument<DocType, InstanceMethodsAndOverrides = object, QueryHelpers = object> =
    HydratedDocument<DocType, BaseMongooseInstanceMethods<DocType, InstanceMethodsAndOverrides>, QueryHelpers>;

type BaseMongooseInstanceMethods<RawDocType, InstanceMethodsAndOverrides> =
  & BaseMongooseDocumentMethods<RawDocType>
  & InstanceMethodsAndOverrides
  & MongooseAssertionsDocumentMethods<RawDocType>;

export type BaseMongoosePaginateModel<RawDocType, InstanceMethodsAndOverrides = object, QueryHelpers = object> =
  & BaseMongooseModelStatics<RawDocType, InstanceMethodsAndOverrides, QueryHelpers>
  & MongooseAssertionsModelStatics<RawDocType>
  & PaginateModel<
      RawDocType,
      QueryHelpers,
      BaseMongooseInstanceMethods<RawDocType, InstanceMethodsAndOverrides>
  >;

export type MongooseDocumentOrObjectId<D> = D | string | Types.ObjectId;
export type MongooseFindOneReturnType<
    RawDocType,
    DocType,
    QueryHelpers = object,
    InstanceMethodsAndOverrides = object,
> = QueryWithHelpers<
        DocType | null,
        DocType,
        QueryHelpers,
        RawDocType,
        'findOne',
        InstanceMethodsAndOverrides
>;

export type OmitMongooseTimestampAndOtherFields<T, K extends PropertyKey = never> = Omit<
    T,
    'createdAt' | 'updatedAt' | K
>;

/**
 * Augment this interface for document methods installed on every built model.
 */
// @ts-expect-error The type parameter is only used by augmentations.
// eslint-disable-next-line unused-imports/no-unused-vars -- The type parameter is only used by augmentations.
export interface BaseMongooseDocumentMethods<RawDocType> {}

/**
 * Augment this interface for statics installed on every built model.
 */
// @ts-expect-error The type parameters are only used by augmentations.
// eslint-disable-next-line unused-imports/no-unused-vars -- The type parameters are only used by augmentations.
export interface BaseMongooseModelStatics<RawDocType, InstanceMethodsAndOverrides = object, QueryHelpers = object> {}
