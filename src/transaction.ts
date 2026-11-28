import type {
    ClientSession,
    Connection,
} from 'mongoose';

import { getDefaultMongooseConnection } from './connection';

export interface WithMongooseTransactionOptions {
    /**
     * Defaults to the default connection.
     */
    connection?: Connection;

    /**
     * When given, `fn` runs with this session instead of in a new transaction, so callers inside a transaction
     * join it.
     */
    session?: ClientSession | null;
}

export async function withMongooseTransaction<T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: WithMongooseTransactionOptions,
): Promise<T> {
    if (options?.session) return await fn(options.session);
    return await (options?.connection ?? getDefaultMongooseConnection()).transaction(fn);
}
