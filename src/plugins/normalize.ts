import getProp from 'es-toolkit/compat/get';
import setProp from 'es-toolkit/compat/set';
import unsetProp from 'es-toolkit/compat/unset';
import {
    Model,
    Schema,
    Types,
} from 'mongoose';
import type {
    Document,
    SchemaType,
} from 'mongoose';
import {
    objectEntries,
    objectFromEntries,
    objectValues,
} from 'ts-extras';
import type { UnknownRecord } from 'type-fest';

import {
    decimal128ToPlainString,
    isNonNullObject,
} from '../_internals';

type DiscriminatorFunction = (name: unknown, schema: unknown, ...args: unknown[]) => unknown;
type DiscriminatorMap = Record<string, { schema: Schema }>;

interface NormalizedPaths {
    decimal128Paths: Array<[path: string, schemaType: SchemaType]>;
    privatePaths: string[];
}

const normalizedPathsCache = new WeakMap<Schema, NormalizedPaths>();
const normalizeTransforms = new WeakSet<object>();
const registeredSchemas = new WeakSet<Schema>();

function containsDecimal128(schemaType: SchemaType): boolean {
    if (schemaType.instance === 'Decimal128') return true;
    const embeddedSchemaType = schemaType.getEmbeddedSchemaType();
    // Subdocuments are normalized by their own schema's transform.
    return !!embeddedSchemaType && !embeddedSchemaType.schema && containsDecimal128(embeddedSchemaType);
}

function decimal128ToString(value: unknown, schemaType: SchemaType): unknown {
    if (schemaType.instance === 'Decimal128') {
        // `flattenDecimals` serializes to `{ $numberDecimal }`; getters may return plain values.
        if (isNonNullObject(value)) {
            if (value._bsontype === 'Decimal128') return decimal128ToPlainString(value);
            return typeof value.$numberDecimal === 'string' ? decimal128ToPlainString(value.$numberDecimal) : value;
        }

        return typeof value === 'bigint' || typeof value === 'number' ? String(value) : value;
    }

    const embeddedSchemaType = schemaType.getEmbeddedSchemaType();
    if (!embeddedSchemaType) return value;
    if (Array.isArray(value)) return value.map((item) => decimal128ToString(item, embeddedSchemaType));
    if (schemaType.instance !== 'Map') return value;
    if (value instanceof Map) {
        const converted = new Map();
        for (const [key, item] of value) converted.set(key, decimal128ToString(item, embeddedSchemaType));
        return converted;
    }

    if (isNonNullObject(value)) {
        const entries = objectEntries(value);
        for (const entry of entries) entry[1] = decimal128ToString(entry[1], embeddedSchemaType);
        return objectFromEntries(entries);
    }

    return value;
}

function getNormalizedPaths(schema: Schema) {
    let normalizedPaths = normalizedPathsCache.get(schema);
    if (normalizedPaths) return normalizedPaths;
    normalizedPaths = {
        decimal128Paths: [],
        privatePaths: [],
    };

    for (const [path, schemaType] of objectEntries(schema.paths)) {
        // Map values are handled through the map path's embedded schema type, not the synthetic `$*` path.
        if (path.split('.').includes('$*')) continue;
        if (schemaType.options?.private) normalizedPaths.privatePaths.push(path);
        else if (containsDecimal128(schemaType)) {
            normalizedPaths.decimal128Paths.push([
                path,
                schemaType,
            ]);
        }
    }

    normalizedPathsCache.set(schema, normalizedPaths);
    return normalizedPaths;
}

/**
 * Child and discriminator schemas are registered too, so register after the schema's paths are defined.
 * `toJSON` options cannot be changed afterwards.
 */
export function mongooseNormalizePlugin(schema: Schema) {
    if (registeredSchemas.has(schema)) return;
    registeredSchemas.add(schema);
    const toJson = schema.get('toJSON');
    const toJsonTransform = toJson?.transform;
    // Discriminator schemas may inherit the base transform, which already uses each document's own schema.
    if (typeof toJsonTransform !== 'function' || !normalizeTransforms.has(toJsonTransform)) {
        // Not `Schema#set`: it copies the options minus the transform onto implicitly created child schemas, which may
        // already be registered and shared with a discriminator's base schema.
        schema.options.toJSON = {
            ...toJson,
            transform(doc, ret, options) {
                normalize(doc, ret);
                if (typeof toJsonTransform !== 'function') return ret;
                const transformed: unknown = toJsonTransform(doc, ret, options);
                return transformed === undefined ? ret : transformed;
            },
        };

        const transform = schema.options.toJSON.transform;
        if (typeof transform === 'function') normalizeTransforms.add(transform);
    }

    const childSchemas = new Set<Schema>(schema.childSchemas.map(({ schema: child }) => child));
    const discriminators = schema.discriminators;
    if (discriminators) objectValues(discriminators).forEach((child) => childSchemas.add(child));
    for (const pathSchemaType of objectValues(schema.paths)) {
        // `childSchemas` omits subdocuments nested in arrays of arrays or maps of arrays.
        let schemaType: SchemaType | undefined = pathSchemaType;
        while (schemaType) {
            const embedded = schemaType as SchemaType & {
                Constructor?: { discriminators?: DiscriminatorMap };
                discriminator?: DiscriminatorFunction;
            };

            if (embedded.schema) {
                childSchemas.add(embedded.schema);
                if (typeof embedded.discriminator === 'function') {
                    embedded.discriminator = registerAfterDiscriminator(embedded.discriminator);
                }
            }

            // Embedded discriminators live on the path's constructor; `schema.discriminators` is keyed by name only,
            // so paths sharing a schema overwrite each other there.
            const embeddedDiscriminators = embedded.Constructor?.discriminators;
            if (embeddedDiscriminators) objectValues(embeddedDiscriminators).forEach((child) => childSchemas.add(child.schema));
            schemaType = schemaType.getEmbeddedSchemaType();
        }
    }

    childSchemas.forEach((child) => child.plugin(mongooseNormalizePlugin));
    schema.static('discriminator', registerAfterDiscriminator(Model.discriminator));
    // `Schema#set` replaces the whole `toJSON` object, which would drop the normalize transform.
    const set = schema.set;
    schema.set = function (this: Schema, ...args: Parameters<Schema['set']>) {
        if (args[0] === 'toJSON' && args.length > 1) {
            throw new Error('toJSON options cannot be changed after mongooseNormalizePlugin is registered.');
        }

        return set.apply(this, args);
    } as Schema['set'];
}

function normalize(doc: Document<unknown>, ret: UnknownRecord) {
    // A data field named `schema` shadows `Document#schema`; the constructor holds the schema Mongoose serializes with.
    const schema = (doc.constructor as { schema?: Schema }).schema ?? doc.schema;
    const { decimal128Paths, privatePaths } = getNormalizedPaths(schema);
    const versionKey = schema.get('versionKey');
    if (typeof versionKey === 'string') unsetProp(ret, versionKey);
    const _id = ret._id;
    delete ret._id;
    if (_id !== undefined) ret.id = _id instanceof Types.ObjectId ? _id.toHexString() : _id;
    for (const path of privatePaths) unsetProp(ret, path);
    for (const [path, schemaType] of decimal128Paths) {
        const value: unknown = getProp(ret, path);
        if (value !== undefined) setProp(ret, path, decimal128ToString(value, schemaType));
    }
}

// Mongoose clones and merges the discriminator schema, so register on the schema it actually uses. Registering before
// the merge would give a schema without its own `toJSON` one, which replaces the inherited options.
function registerAfterDiscriminator<T extends (this: unknown, ...args: never[]) => unknown>(discriminator: T) {
    return function (this: unknown, ...args: Parameters<T>): ReturnType<T> {
        const result = discriminator.apply(this, args) as ReturnType<T>;
        const { schema } = result as { schema?: unknown };
        if (schema instanceof Schema) schema.plugin(mongooseNormalizePlugin);
        return result;
    };
}
