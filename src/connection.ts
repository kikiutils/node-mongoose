import mongoose from 'mongoose';
import type { Connection } from 'mongoose';

import {
    customMongooseOptions,
    mongooseConnectionState,
} from './_internals';

/**
 * @throws {Error} If `MONGODB_URI` is unset or empty while the default connection has not been created.
 */
export function getDefaultMongooseConnection(): Connection {
    if (mongooseConnectionState.defaultConnection) return mongooseConnectionState.defaultConnection;
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI must be set before the default connection is created.');
    return mongooseConnectionState.defaultConnection = mongoose.createConnection(
        uri,
        customMongooseOptions.defaultConnectionOptions,
    );
}
