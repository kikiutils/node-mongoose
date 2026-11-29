import type {
    ClientSession,
    Connection,
} from 'mongoose';
import {
    describe,
    it,
    vi,
} from 'vitest';

import { withMongooseTransaction } from '../src/transaction';

describe('withMongooseTransaction', () => {
    it('should join a given session without starting a transaction', async ({ expect }) => {
        const session = {} as ClientSession;
        const connection = { transaction: vi.fn<Connection['transaction']>() } as unknown as Connection;
        const fn = vi.fn(async () => 'result');

        await expect(withMongooseTransaction(
            fn,
            {
                connection,
                session,
            },
        )).resolves.toBe('result');

        expect(fn).toHaveBeenCalledExactlyOnceWith(session);
        expect(connection.transaction).not.toHaveBeenCalled();
    });

    it('should start a transaction on the connection without a session', async ({ expect }) => {
        const session = {} as ClientSession;
        const transaction = vi.fn(async (fn: (session: ClientSession) => Promise<unknown>) => await fn(session));
        const connection = { transaction } as unknown as Connection;

        const fn = vi.fn(async () => 'result');

        await expect(withMongooseTransaction(
            fn,
            {
                connection,
                session: null,
            },
        )).resolves.toBe('result');

        expect(connection.transaction).toHaveBeenCalledOnce();
        expect(fn).toHaveBeenCalledExactlyOnceWith(session);
    });
});
