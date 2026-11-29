import type {
    CallbackError,
    HydratedDocument,
    Model,
    mongo,
    PopulateOptions,
    QueryFilter,
    QueryOptions,
    Schema,
} from 'mongoose';

export type PaginateDocument<
    T,
    TMethods,
    TQueryHelpers,
    O extends PaginateOptions = object,
> = O['lean'] extends true
    ? PaginateDocumentLeanResult<T, O>
    : HydratedDocument<T, TMethods, TQueryHelpers>;

type PaginateDocumentLeanResult<T, O extends PaginateOptions> =
    O['leanWithId'] extends true
        ? T & { id: string }
        : O['leanWithVirtuals'] extends true
            // eslint-disable-next-line ts/no-explicit-any -- Virtuals are not in `T`, and `unknown` would make reading them fail to compile.
            ? T & { [key: string]: any }
            : T;

export interface PaginateCustomLabels<T = boolean | string | undefined> {
    docs?: T;
    hasNextPage?: T;
    hasPrevPage?: T;
    limit?: T;
    meta?: T;
    nextPage?: T;
    page?: T;
    pagingCounter?: T;
    prevPage?: T;
    totalDocs?: T;
    totalPages?: T;
}

export interface PaginateModel<RawDocType, QueryHelpers = object, InstanceMethodsAndOverrides = object> extends Model<
    RawDocType,
    QueryHelpers,
    InstanceMethodsAndOverrides
> {
    paginate: {
        <O extends PaginateOptions>(
            query?: QueryFilter<RawDocType>,
            options?: O,
            callback?: (
                err: CallbackError,
                result: PaginateResult<PaginateDocument<RawDocType, InstanceMethodsAndOverrides, QueryHelpers, O>>,
            ) => void
        ): Promise<PaginateResult<PaginateDocument<RawDocType, InstanceMethodsAndOverrides, QueryHelpers, O>>>;

        <UserType = RawDocType, O extends PaginateOptions = PaginateOptions>(
            query?: QueryFilter<RawDocType>,
            options?: O,
            callback?: (
                err: CallbackError,
                result: PaginateResult<PaginateDocument<UserType, InstanceMethodsAndOverrides, QueryHelpers, O>>,
            ) => void
        ): Promise<PaginateResult<PaginateDocument<UserType, InstanceMethodsAndOverrides, QueryHelpers, O>>>;

        <UserType = RawDocType>(
            query?: QueryFilter<RawDocType>,
            options?: PaginateOptions,
            callback?: (
                err: CallbackError,
                result: PaginateResult<
                    PaginateDocument<UserType, InstanceMethodsAndOverrides, QueryHelpers, PaginateOptions>
                >,
            ) => void
        ): Promise<
            PaginateResult<PaginateDocument<UserType, InstanceMethodsAndOverrides, QueryHelpers, PaginateOptions>>
        >;
    };
}

export interface PaginateOptions {
    allowDiskUse?: boolean;
    collation?: mongo.CollationOptions;
    customLabels?: PaginateCustomLabels;
    forceCountFn?: boolean;
    lean?: boolean;
    leanWithId?: boolean;
    leanWithVirtuals?: boolean;
    limit?: number;
    offset?: number;
    options?: QueryOptions;
    page?: number;

    /**
     * If `false`, the pagination plugin does not apply its page-based `skip` or `limit`. Explicit query options
     * and other query conditions still apply.
     *
     * @defaultValue `true`, unless overridden by plugin-wide defaults.
     */
    pagination?: boolean;
    populate?: PopulateOptions | PopulateOptions[] | string | string[];
    projection?: unknown;
    read?: PaginateReadOptions;
    select?: object | string;
    sort?: object | string;
    useCustomCountFn?: () => Promise<number>;
    useEstimatedCount?: boolean;
}

export interface PaginateReadOptions {
    pref: string;
    tags?: unknown[];
}

export interface PaginateResult<T> {
    [customLabel: string]: boolean | null | number | T[] | undefined;
    docs: T[];
    hasNextPage: boolean;
    hasPrevPage: boolean;
    limit: number;
    // eslint-disable-next-line ts/no-explicit-any -- Holds the pagination fields under a custom label; it must fit the index signature, which an object type does not.
    meta?: any;
    nextPage?: null | number;
    offset: number;
    page?: number;
    pagingCounter: number;
    prevPage?: null | number;
    totalDocs: number;
    totalPages: number;
}

declare module 'mongoose' {
    interface Query<
        ResultType,
        // eslint-disable-next-line unused-imports/no-unused-vars -- Merged declarations must repeat all of Mongoose's type parameters.
        DocType,
        THelpers = NonNullable<unknown>,
        RawDocType = unknown,
        // eslint-disable-next-line unused-imports/no-unused-vars -- Merged declarations must repeat all of Mongoose's type parameters.
        QueryOp = 'find',
        TDocOverrides = Record<string, never>,
    > {
        paginate: {
            <O extends PaginateOptions>(options?: O): Promise<
                PaginateResult<PaginateDocument<RawDocType, TDocOverrides, THelpers, O>>
            >;

            <UserType = ResultType, O extends PaginateOptions = PaginateOptions>(options?: O): Promise<
                PaginateResult<PaginateDocument<UserType, TDocOverrides, THelpers, O>>
            >;

            <UserType = ResultType>(options?: PaginateOptions): Promise<
                PaginateResult<PaginateDocument<UserType, TDocOverrides, THelpers, PaginateOptions>>
            >;
        };
    }
}

// Stands in for the plugin's default export; tsconfig `paths` maps the plugin package to this file.
declare function _(schema: Schema): void;

export default _;
