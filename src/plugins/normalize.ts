import {
    get as getProp,
    set as setProp,
    unset as unsetProp,
} from 'es-toolkit/compat';
import { Types } from 'mongoose';
import type {
    Schema,
    SchemaType,
} from 'mongoose';
import {
    objectEntries,
    objectFromEntries,
} from 'ts-extras';

export interface MongooseNormalizePluginOptions {
    applyToChildSchemas?: boolean;
    idKey?: '_id' | 'id';
    toHexIdIfObjectId?: boolean;
}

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
        if (value !== null && typeof value === 'object') {
            const decimal = value as { $numberDecimal?: unknown; _bsontype?: unknown };
            if (decimal._bsontype === 'Decimal128') return (value as Types.Decimal128).toString();
            return typeof decimal.$numberDecimal === 'string' ? decimal.$numberDecimal : value;
        }

        return typeof value === 'bigint' || typeof value === 'number' ? String(value) : value;
    }

    const embeddedSchemaType = schemaType.getEmbeddedSchemaType();
    if (!embeddedSchemaType) return value;
    if (Array.isArray(value)) return value.map((item) => decimal128ToString(item, embeddedSchemaType));
    if (schemaType.instance !== 'Map') return value;
    if (value instanceof Map) {
        return new Map([...value].map(([key, item]) => [
            key,
            decimal128ToString(item, embeddedSchemaType),
        ]));
    }

    if (value !== null && typeof value === 'object') {
        return objectFromEntries(
            objectEntries(value).map(([key, item]) => [
                key,
                decimal128ToString(item, embeddedSchemaType),
            ]),
        );
    }

    return value;
}

/**
 * Paths are collected at registration, so register after the schema's paths are defined.
 */
export function mongooseNormalizePlugin(
    schema: Schema,
    pluginOptions?: MongooseNormalizePluginOptions,
) {
    if (registeredSchemas.has(schema)) return;
    registeredSchemas.add(schema);

    const decimal128Paths: Array<[path: string, schemaType: SchemaType]> = [];
    const privatePaths: string[] = [];
    for (const [path, schemaType] of objectEntries(schema.paths)) {
        // Map values are handled through the map path's embedded schema type, not the synthetic `$*` path.
        if (path.split('.').includes('$*')) continue;
        if (schemaType.options?.private) privatePaths.push(path);
        else if (containsDecimal128(schemaType)) {
            decimal128Paths.push([
                path,
                schemaType,
            ]);
        }
    }

    const toJson = schema.get('toJSON');
    const toJsonTransform = toJson?.transform;
    schema.set(
        'toJSON',
        {
            ...toJson,
            transform(doc, ret, options) {
                const versionKey = schema.get('versionKey');
                if (typeof versionKey === 'string') unsetProp(ret, versionKey);
                let _id = ret._id;
                delete ret._id;
                if (pluginOptions?.toHexIdIfObjectId !== false && _id instanceof Types.ObjectId) {
                    _id = _id.toHexString();
                }

                if (_id !== undefined) ret[pluginOptions?.idKey ?? 'id'] = _id;

                for (const path of privatePaths) unsetProp(ret, path);
                for (const [path, schemaType] of decimal128Paths) {
                    const value = getProp(ret, path);
                    if (value !== undefined) setProp(ret, path, decimal128ToString(value, schemaType));
                }

                if (typeof toJsonTransform !== 'function') return ret;
                const transformed = toJsonTransform(doc as any, ret as any, options as any);
                return transformed === undefined ? ret : transformed;
            },
        },
    );

    if (pluginOptions?.applyToChildSchemas !== false) {
        schema.childSchemas.forEach(({ schema: child }) => child.plugin(mongooseNormalizePlugin, pluginOptions));
    }
}
