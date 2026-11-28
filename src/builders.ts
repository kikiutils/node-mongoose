import type {
    Connection,
    Schema,
} from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';

import { beforeModelBuildHooks } from './_internals';
import { getDefaultMongooseConnection } from './connection';
import { mongooseAssertionsPlugin } from './plugins/assertions';
import { mongooseLeanDecimal128ToStringPlugin } from './plugins/lean-decimal128-to-string';
import type { MongooseLeanDecimal128ToStringPluginOptions } from './plugins/lean-decimal128-to-string';
import { mongooseNormalizePlugin } from './plugins/normalize';
import type { BaseMongoosePaginateModel } from './types';

const builtSchemas = new WeakSet<object>();

export interface BuildMongooseModelOptions {
    connection?: Connection;
    plugins?: {
        leanDecimal128ToString?: boolean | MongooseLeanDecimal128ToStringPluginOptions;
        normalize?: boolean;
    };
}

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
    // Hook settings such as `toJSON` and `timestamps` must be in place before the plugins and defaults below read them,
    // and a rebuilt schema has its `toJSON` options locked. Copied because a hook may remove itself while running.
    if (!builtSchemas.has(schema)) [...beforeModelBuildHooks].forEach((hook) => hook(schema));
    builtSchemas.add(schema);
    const leanDecimal128ToStringPluginOptions = options?.plugins?.leanDecimal128ToString;
    if (leanDecimal128ToStringPluginOptions !== false) {
        schema.plugin(
            mongooseLeanDecimal128ToStringPlugin,
            leanDecimal128ToStringPluginOptions === true ? undefined : leanDecimal128ToStringPluginOptions,
        );
    }

    schema.plugin(mongooseAssertionsPlugin);
    schema.plugin(mongoosePaginate);
    // Schema#set('timestamps') registers the timestamp hooks again, so only fill in the default.
    if (schema.get('timestamps') === undefined) schema.set('timestamps', true);
    // Registered last because it locks the schema's `toJSON` options.
    if (options?.plugins?.normalize !== false) schema.plugin(mongooseNormalizePlugin);
    return connection.model<DocType, Model, QueryHelpers>(name, schema, collection);
}
