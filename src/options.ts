import type {
    ConnectOptions,
    Schema,
} from 'mongoose';

import {
    customMongooseOptions,
    mongooseConnectionState,
} from './_internals';
import type { BaseMongoosePaginateModel } from './types';

export interface CustomMongooseOptions {
    /**
     * Runs on every schema passed to `buildMongooseModel`, after the built-in plugins and timestamps are applied
     * and before the model is compiled.
     */
    beforeModelBuild?: <
        DocType,
        Model extends BaseMongoosePaginateModel<DocType, InstanceMethodsAndOverrides, QueryHelpers>,
        InstanceMethodsAndOverrides = object,
        QueryHelpers = object,
    >(
        schema: Schema<
            DocType,
            Model,
            InstanceMethodsAndOverrides,
            QueryHelpers
        >,
    ) => void;

    defaultConnectionOptions?: ConnectOptions;
}

/**
 * @throws {Error} If `defaultConnectionOptions` is set after the default connection has been created.
 */
export function setCustomMongooseOptions<K extends keyof CustomMongooseOptions>(
    key: K,
    value: CustomMongooseOptions[K],
) {
    if (key === 'defaultConnectionOptions' && mongooseConnectionState.defaultConnection) {
        throw new Error('Default connection options must be set before the default connection is created.');
    }

    customMongooseOptions[key] = value;
}
