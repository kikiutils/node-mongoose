import type {
    Connection,
    Schema,
} from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';

import { customMongooseOptions } from './_internals';
import { getDefaultMongooseConnection } from './connection';
import { mongooseAssertionsPlugin } from './plugins/assertions';
import { mongooseLeanDecimal128ToStringPlugin } from './plugins/lean-decimal128-to-string';
import type { MongooseLeanDecimal128ToStringPluginOptions } from './plugins/lean-decimal128-to-string';
import { mongooseNormalizePlugin } from './plugins/normalize';
import type { MongooseNormalizePluginOptions } from './plugins/normalize';
import type { BaseMongoosePaginateModel } from './types';

export interface BuildMongooseModelOptions {
    /**
     * Defaults to the lazily created default connection.
     */
    connection?: Connection;
    plugins?: {
        /**
         * An object enables the plugin with custom options.
         *
         * @defaultValue `true`
         */
        leanDecimal128ToString?: boolean | MongooseLeanDecimal128ToStringPluginOptions;

        /**
         * An object enables the plugin with custom options.
         *
         * @defaultValue `true`
         */
        normalize?: boolean | MongooseNormalizePluginOptions;
    };
}

/**
 * Registers the package plugins on `schema` (mutating it) and compiles the model.
 *
 * @remarks
 * Timestamps are enabled unless the schema configures `timestamps` itself; set `timestamps: false` in the schema
 * options to disable them.
 */
export function buildMongooseModel<
    DocType,
    Model extends BaseMongoosePaginateModel<DocType, InstanceMethodsAndOverrides, QueryHelpers>,
    InstanceMethodsAndOverrides = object,
    QueryHelpers = object,
>(
    collection: string,
    name: string,
    schema: Schema<DocType, Model, InstanceMethodsAndOverrides, QueryHelpers>,
    options?: BuildMongooseModelOptions,
): Model {
    // Resolve first so a missing default connection fails before the schema is mutated.
    const connection = options?.connection ?? getDefaultMongooseConnection();
    const leanDecimal128ToStringPluginOptions = options?.plugins?.leanDecimal128ToString;
    if (leanDecimal128ToStringPluginOptions !== false) {
        schema.plugin(
            mongooseLeanDecimal128ToStringPlugin,
            leanDecimal128ToStringPluginOptions === true ? undefined : leanDecimal128ToStringPluginOptions,
        );
    }

    const normalizePluginOptions = options?.plugins?.normalize;
    if (normalizePluginOptions !== false) {
        schema.plugin(mongooseNormalizePlugin, normalizePluginOptions === true ? undefined : normalizePluginOptions);
    }

    schema.plugin(mongooseAssertionsPlugin);
    schema.plugin(mongoosePaginate);
    // Schema#set('timestamps') registers the timestamp hooks again, so only fill in the default.
    if (schema.get('timestamps') === undefined) schema.set('timestamps', true);
    customMongooseOptions.beforeModelBuild?.(schema);
    return connection.model<DocType, Model, QueryHelpers>(name, schema, collection);
}
