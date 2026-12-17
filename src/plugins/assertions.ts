import type {
    ClientSession,
    Model,
    mongo,
    MongooseUpdateQueryOptions,
    QueryFilter,
    QueryOptions,
    Schema,
    UpdateQuery,
    UpdateWithAggregationPipeline,
} from 'mongoose';

import { assertMongooseUpdateSuccess } from '../assertions';
import { MongooseUpdateConflictError } from '../errors/mongoose-update-conflict-error';

type UpdateIfUnmodified<RawDocType, Result> = (
    updatedAt: Date | number | string,
    update: UpdateQuery<RawDocType> | UpdateWithAggregationPipeline,
    options?: UpdateIfUnmodifiedOptions,
) => Promise<Result>;

export interface MongooseAssertionsDocumentMethods<RawDocType> {
    /**
     * @throws {MongooseUpdateConflictError} If no document matches the id and timestamp.
     */
    assertUpdateIfUnmodified: UpdateIfUnmodified<RawDocType, void>;

    /**
     * @throws {Error} If the document's `_id` is undefined, e.g. after a projection excludes it.
     */
    assertUpdateSuccess: (
        update?: UpdateQuery<RawDocType> | UpdateWithAggregationPipeline,
        options?: null | QueryOptions,
    ) => Promise<void>;

    /**
     * The atomic timestamp check cannot detect writes that preserve `updatedAt`, including writes in the same millisecond.
     *
     * @throws {Error} If the schema has no `updatedAt` timestamp or the document has no `_id`.
     */
    updateIfUnmodified: UpdateIfUnmodified<RawDocType, boolean>;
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

/**
 * Options such as `upsert` and `timestamps` could bypass the timestamp check or suppress the timestamp update.
 */
export interface UpdateIfUnmodifiedOptions {
    /** Defaults to the document session. Explicit `null` also opts out of the ambient transaction. */
    session?: ClientSession | null;

    /** Required by Mongoose to accept an aggregation-pipeline (array) update. */
    updatePipeline?: boolean;
}

interface UpdateIfUnmodifiedThis {
    $session: () => ClientSession | null;
    _id: unknown;
    constructor: Model<unknown>;
}

function getUpdatedAtPath(schema: Schema) {
    const timestamps = schema.get('timestamps');
    let path: unknown;
    if (timestamps === true) path = 'updatedAt';
    else if (timestamps && typeof timestamps === 'object') {
        path = timestamps.updatedAt === true || !('updatedAt' in timestamps) ? 'updatedAt' : timestamps.updatedAt;
    }

    // Mongoose skips timestamp paths it cannot name, e.g. `{ updatedAt: '' }`, so require the path to exist.
    if (typeof path === 'string' && schema.path(path)) return path;
    throw new Error('updateIfUnmodified requires the schema to have an updatedAt timestamp');
}

export function mongooseAssertionsPlugin(schema: Schema) {
    schema.method('updateIfUnmodified', updateIfUnmodified);
    schema.method(
        'assertUpdateIfUnmodified',
        async function (this: UpdateIfUnmodifiedThis, ...args: Parameters<UpdateIfUnmodified<unknown, void>>) {
            if (await updateIfUnmodified.apply(this, args)) return;
            throw new MongooseUpdateConflictError('Document was modified or deleted');
        },
    );

    schema.method(
        'assertUpdateSuccess',
        async function (update?: UpdateQuery<unknown> | UpdateWithAggregationPipeline, options?: null | QueryOptions) {
            const query = this.updateOne(update, options);
            // Document#updateOne sets the filter in its own query pre hook, after document middleware.
            query.pre(() => {
                if (query.getFilter()._id === undefined) throw new Error('assertUpdateSuccess requires the document _id');
            });

            return await assertMongooseUpdateSuccess(query);
        },
    );

    schema.static(
        'assertUpdateManySuccess',
        async function (
            this: Model<unknown>,
            filter: QueryFilter<unknown>,
            update: UpdateQuery<unknown> | UpdateWithAggregationPipeline,
            options?: (mongo.UpdateOptions & MongooseUpdateQueryOptions) | null,
            minModifiedCount?: number,
        ) {
            return await assertMongooseUpdateSuccess(this.updateMany(filter, update, options), minModifiedCount);
        },
    );

    schema.static(
        'assertUpdateOneSuccess',
        async function (
            this: Model<unknown>,
            filter: QueryFilter<unknown>,
            update: UpdateQuery<unknown> | UpdateWithAggregationPipeline,
            options?: (mongo.UpdateOptions & MongooseUpdateQueryOptions) | null,
        ) {
            return await assertMongooseUpdateSuccess(this.updateOne(filter, update, options));
        },
    );
}

async function updateIfUnmodified(
    this: UpdateIfUnmodifiedThis,
    updatedAt: Date | number | string,
    update: UpdateQuery<unknown> | UpdateWithAggregationPipeline,
    options?: UpdateIfUnmodifiedOptions,
) {
    // With `ignoreUndefined`, an undefined `_id` would be dropped from the filter and match another document.
    if (this._id === null || this._id === undefined) throw new Error('updateIfUnmodified requires the document _id');
    const session = options && 'session' in options ? options.session : this.$session() ?? undefined;
    const model = this.constructor;
    const result = await model.updateOne(
        {
            _id: this._id,
            [getUpdatedAtPath(model.schema)]: updatedAt,
        },
        update,
        {
            // Mongoose supplies an ambient session only when the key is absent, and accepts null despite its driver types.
            ...session === undefined ? {} : { session: session as ClientSession },
            ...options?.updatePipeline === undefined ? {} : { updatePipeline: options.updatePipeline },
        },
    );

    if (!result.acknowledged) throw new Error('Update was not acknowledged');
    return result.matchedCount === 1;
}
