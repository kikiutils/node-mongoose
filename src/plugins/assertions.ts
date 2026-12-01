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
     * @throws {MongooseUpdateConflictError} If the document was changed or deleted after `updatedAt`.
     */
    assertUpdateIfUnmodified: UpdateIfUnmodified<RawDocType, void>;
    assertUpdateSuccess: (
        update?: UpdateQuery<RawDocType> | UpdateWithAggregationPipeline,
        options?: null | QueryOptions,
    ) => Promise<void>;

    /**
     * Updates the document only if its `updatedAt` timestamp still equals `updatedAt`, in one atomic `updateOne`, and
     * returns whether it did. Every update through Mongoose sets a new `updatedAt`, so any change in between, or a
     * deletion, makes it return `false`; timestamps have millisecond precision, so two writes within the same
     * millisecond are not told apart. Uses `options.session` if given, otherwise the document's session.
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
 * Only the session is configurable: other update options such as `upsert` or `timestamps` would break the guarantee
 * that a successful update writes a new `updatedAt`.
 */
export interface UpdateIfUnmodifiedOptions {
    session?: ClientSession | null;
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
        // Without a session the key is omitted, so `transactionAsyncLocalStorage` can still supply one. An explicit
        // `null` opts out of any session, as Mongoose's own options do, although its types only allow `undefined`.
        session === undefined ? undefined : { session: session as ClientSession },
    );

    if (!result.acknowledged) throw new Error('Update was not acknowledged');
    return result.matchedCount === 1;
}
