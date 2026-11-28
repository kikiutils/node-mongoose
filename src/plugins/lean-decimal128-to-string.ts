import type {
    Query,
    Schema,
    SchemaType,
    Types,
} from 'mongoose';
import {
    objectHasOwn,
    objectKeys,
    objectValues,
} from 'ts-extras';

import { decimal128ToPlainString } from '../_internals';

declare module 'mongoose' {
    interface LeanOptions {
        decimal128ToString?: boolean;
    }
}

export interface MongooseLeanDecimal128ToStringPluginOptions {
    enabledByDefault?: boolean;
}

const conversionPathsCache = new WeakMap<Schema, Array<[pathSegments: string[], schemaType: SchemaType]>>();
const registeredSchemas = new WeakSet<Schema>();

const isNonNullObject = (value: unknown): value is Record<string, any> => value !== null && typeof value === 'object';

function canContainMarkedDecimal128(schemaType: SchemaType): boolean {
    // Subdocument schemas are filtered by their own cached paths when converted.
    if (schemaType.schema) return true;
    if (schemaType.instance === 'Decimal128') return schemaType.options.leanDecimal128ToString === true;
    const embeddedSchemaType = schemaType.getEmbeddedSchemaType();
    return !!embeddedSchemaType && canContainMarkedDecimal128(embeddedSchemaType);
}

function convertDocument(schema: Schema, value: unknown) {
    if (!isNonNullObject(value)) return;
    const discriminatorKey = schema.get('discriminatorKey') ?? '__t';
    const discriminatorSchema = schema.discriminators && objectValues(schema.discriminators).find(
        (childSchema) => childSchema.get('discriminatorKey') === discriminatorKey
          && (childSchema as Schema & { discriminatorMapping?: { value: unknown } }).discriminatorMapping?.value
          === value[discriminatorKey],
    );

    for (const [pathSegments, schemaType] of getConversionPaths(discriminatorSchema ?? schema)) {
        convertPath(value, pathSegments, schemaType);
    }
}

function convertPath(value: unknown, pathSegments: string[], schemaType: SchemaType) {
    if (Array.isArray(value)) {
        value.forEach((item) => convertPath(item, pathSegments, schemaType));
        return;
    }

    if (!isNonNullObject(value)) return;
    const [key, ...remainingPathSegments] = pathSegments;
    if (key === undefined || !objectHasOwn(value, key)) return;
    if (remainingPathSegments.length) convertPath(value[key], remainingPathSegments, schemaType);
    else value[key] = convertValue(value[key], schemaType);
}

function convertValue(value: unknown, schemaType: SchemaType): unknown {
    if (value === null || value === undefined) return value;
    const embeddedSchemaType = schemaType.getEmbeddedSchemaType();
    if (embeddedSchemaType && Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
            if (objectHasOwn(value, i)) value[i] = convertValue(value[i], embeddedSchemaType);
        }

        return value;
    }

    if (embeddedSchemaType && schemaType.instance === 'Map') {
        if (value instanceof Map) value.forEach((item, key) => value.set(key, convertValue(item, embeddedSchemaType)));
        else if (isNonNullObject(value)) {
            for (const key of objectKeys(value)) value[key] = convertValue(value[key], embeddedSchemaType);
        }

        return value;
    }

    if (schemaType.schema) {
        convertDocument(schemaType.schema, value);
        return value;
    }

    if (
        schemaType.instance === 'Decimal128'
        && schemaType.options.leanDecimal128ToString === true
        && isNonNullObject(value)
        && value._bsontype === 'Decimal128'
    ) return decimal128ToPlainString(value as Types.Decimal128);

    return value;
}

function getConversionPaths(schema: Schema) {
    let conversionPaths = conversionPathsCache.get(schema);
    if (conversionPaths) return conversionPaths;
    conversionPaths = [];
    schema.eachPath((path, schemaType) => {
        // Maps are handled through their embedded schema type, not their synthetic $* path.
        const pathSegments = path.split('.');
        if (!pathSegments.includes('$*') && canContainMarkedDecimal128(schemaType)) {
            conversionPaths.push([
                pathSegments,
                schemaType,
            ]);
        }
    });

    conversionPathsCache.set(schema, conversionPaths);
    return conversionPaths;
}

/**
 * Converts paths marked by `s.decimal128().setToStringGetter()` on lean queries.
 *
 * @remarks
 * Aggregate results are intentionally not transformed, and neither are queries using
 * `lean({ decimal128ToString: false })`, although the inferred types of such paths still say `string`. Convertible
 * paths are collected per schema on its first converted query; paths added later are ignored.
 */
export function mongooseLeanDecimal128ToStringPlugin(
    schema: Schema,
    pluginOptions?: MongooseLeanDecimal128ToStringPluginOptions,
) {
    if (registeredSchemas.has(schema)) return;
    registeredSchemas.add(schema);

    function convertResult(query: Query<unknown, unknown>, result: unknown) {
        const leanOptions = query.mongooseOptions().lean;
        if (!leanOptions) return result;
        const conversionEnabled = typeof leanOptions === 'object'
            ? leanOptions.decimal128ToString ?? pluginOptions?.enabledByDefault ?? true
            : pluginOptions?.enabledByDefault ?? true;

        if (!conversionEnabled) return result;
        const document = query.getOptions().includeResultMetadata && isNonNullObject(result) ? result.value : result;
        const querySchema = query.model.schema;
        if (Array.isArray(document)) document.forEach((value) => convertDocument(querySchema, value));
        else convertDocument(querySchema, document);

        return result;
    }

    // Find cursors do not run post('find'); match Mongoose's query/cursor transform surfaces.
    schema.pre(
        'find',
        function (this: Query<unknown, unknown>) {
            this.transform((result) => convertResult(this, result));
        },
    );

    schema.post(
        [
            'findOne',
            'findOneAndUpdate',
            'findOneAndDelete',
            'findOneAndReplace',
        ],
        function (this: Query<unknown, unknown>, result: unknown) {
            convertResult(this, result);
        },
    );
}
