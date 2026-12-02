import type {
    ClientSession,
    Connection,
} from 'mongoose';

import { getDefaultMongooseConnection } from './connection';

export interface WithMongooseTransactionOptions {
    connection?: Connection;
    /**
     * An existing session is reused even when it has no active transaction.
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
