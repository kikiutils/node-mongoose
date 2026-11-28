import type {
    HydratedDocument,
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
 * Raw document type with an ObjectId by default, or the `_id` type declared in T.
 * Set IdField to false for schemas with `_id: false`. Nested fields are left unchanged.
 */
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

/**
 * Hydrated document of a model built with `buildMongooseModel`, including the methods its plugins add.
 */
export type BaseMongooseHydratedDocument<DocType, InstanceMethodsAndOverrides = object, QueryHelpers = object> =
    HydratedDocument<DocType, InstanceMethodsAndOverrides & MongooseAssertionsDocumentMethods<DocType>, QueryHelpers>;

export type BaseMongoosePaginateModel<RawDocType, InstanceMethodsAndOverrides = object, QueryHelpers = object> =
  & BaseMongooseModelStatics<RawDocType, InstanceMethodsAndOverrides, QueryHelpers>
  & MongooseAssertionsModelStatics<RawDocType>
  & PaginateModel<
      RawDocType,
      QueryHelpers,
      InstanceMethodsAndOverrides & MongooseAssertionsDocumentMethods<RawDocType>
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
 * Augment this interface to type statics added to every built model, e.g. from `beforeModelBuild`.
 */
// @ts-expect-error The type parameters are only used by augmentations.
// eslint-disable-next-line unused-imports/no-unused-vars
export interface BaseMongooseModelStatics<RawDocType, InstanceMethodsAndOverrides = object, QueryHelpers = object> {}
