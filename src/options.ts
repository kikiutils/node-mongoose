import type {
    ConnectOptions,
    Schema,
} from 'mongoose';

import {
    beforeModelBuildHooks,
    customMongooseOptions,
    mongooseConnectionState,
} from './_internals';

// eslint-disable-next-line ts/no-explicit-any -- Hooks receive every built schema; narrower generics reject them, as with Mongoose's `PluginFunction`.
export type BeforeMongooseModelBuildHook = (schema: Schema<any, any, any, any>) => void;

export interface CustomMongooseOptions {
    defaultConnectionOptions?: ConnectOptions;
}

/**
 * Hooks run in registration order on every schema passed to `buildMongooseModel`, once per schema, before the
 * package plugins and the `timestamps` default are applied.
 *
 * @returns A function that removes the hook.
 */
export function addBeforeMongooseModelBuildHook(hook: BeforeMongooseModelBuildHook) {
    // Wrapping keeps each registration distinct, so removing one never removes another of the same function.
    const registration: BeforeMongooseModelBuildHook = (schema) => hook(schema);
    beforeModelBuildHooks.push(registration);
    return () => {
        const index = beforeModelBuildHooks.indexOf(registration);
        if (index !== -1) beforeModelBuildHooks.splice(index, 1);
    };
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
