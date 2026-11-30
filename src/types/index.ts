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
 * Accepts every built model; Mongoose's model type parameters are invariant, so only `any` in each of them does. Its
 * query methods return `any`: assign it to `BaseMongoosePaginateModel<unknown>` (no cast needed) for typed calls.
 */
// eslint-disable-next-line ts/no-explicit-any -- See above.
export type AnyBaseMongoosePaginateModel = BaseMongoosePaginateModel<any, any, any>;

/**
 * Its query methods return `any`: assign it to `Model<unknown>` (no cast needed) for typed calls.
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
 * Augment this interface to type methods added to the documents of every built model, e.g. from a
 * `addBeforeMongooseModelBuildHook` hook.
 */
// @ts-expect-error The type parameter is only used by augmentations.
// eslint-disable-next-line unused-imports/no-unused-vars -- The type parameter is only used by augmentations.
export interface BaseMongooseDocumentMethods<RawDocType> {}

/**
 * Augment this interface to type statics added to every built model, e.g. from a `addBeforeMongooseModelBuildHook`
 * hook.
 */
// @ts-expect-error The type parameters are only used by augmentations.
// eslint-disable-next-line unused-imports/no-unused-vars -- The type parameters are only used by augmentations.
export interface BaseMongooseModelStatics<RawDocType, InstanceMethodsAndOverrides = object, QueryHelpers = object> {}
