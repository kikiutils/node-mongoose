import type {
    mongo,
    MongooseUpdateQueryOptions,
    QueryFilter,
    QueryOptions,
    Schema,
    UpdateQuery,
    UpdateWithAggregationPipeline,
} from 'mongoose';

import { assertMongooseUpdateSuccess } from '../assertions';

export interface MongooseAssertionsDocumentMethods<RawDocType> {
    assertUpdateSuccess: (
        update?: UpdateQuery<RawDocType> | UpdateWithAggregationPipeline,
        options?: null | QueryOptions,
    ) => Promise<void>;
}

export interface MongooseAssertionsModelStatics<RawDocType> {
    assertUpdateManySuccess: (
        filter: QueryFilter<RawDocType>,
        update: UpdateQuery<RawDocType> | UpdateWithAggregationPipeline,
        options?: (mongo.UpdateOptions & MongooseUpdateQueryOptions<RawDocType>) | null,
        minModifiedCount?: number,
    ) => Promise<void>;

    assertUpdateOneSuccess: (
        filter: QueryFilter<RawDocType>,
        update: UpdateQuery<RawDocType> | UpdateWithAggregationPipeline,
        options?: (mongo.UpdateOptions & MongooseUpdateQueryOptions<RawDocType>) | null,
    ) => Promise<void>;
}

export function mongooseAssertionsPlugin(schema: Schema) {
    schema.method(
        'assertUpdateSuccess',
        async function (update?: UpdateQuery<any> | UpdateWithAggregationPipeline, options?: null | QueryOptions) {
            return await assertMongooseUpdateSuccess(this.updateOne(update, options));
        },
    );

    schema.static(
        'assertUpdateManySuccess',
        async function (
            filter: QueryFilter<any>,
            update: UpdateQuery<any> | UpdateWithAggregationPipeline,
            options?: (mongo.UpdateOptions & MongooseUpdateQueryOptions<any>) | null,
            minModifiedCount?: number,
        ) {
            return await assertMongooseUpdateSuccess(this.updateMany(filter, update, options), minModifiedCount);
        },
    );

    schema.static(
        'assertUpdateOneSuccess',
        async function (
            filter: QueryFilter<any>,
            update: UpdateQuery<any> | UpdateWithAggregationPipeline,
            options?: (mongo.UpdateOptions & MongooseUpdateQueryOptions<any>) | null,
        ) {
            return await assertMongooseUpdateSuccess(this.updateOne(filter, update, options));
        },
    );
}
