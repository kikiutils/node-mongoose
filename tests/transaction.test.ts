import {
    mongo,
    Mongoose,
} from 'mongoose';
import {
    describe,
    expectTypeOf,
    it,
    vi,
} from 'vitest';

import { withMongooseTransaction } from '../src/transaction';

describe('withMongooseTransaction', () => {
    it.for([
        true,
        false,
    ])('should reuse a given session with inTransaction=%s', async (active, { expect }) => {
        await using client = new mongo.MongoClient('mongodb://localhost');
        await using session = client.startSession();
        if (active) session.startTransaction();
        const result = withMongooseTransaction(
            async (current) => {
                expect(current.inTransaction()).toBe(active);
                return current;
            },
            { session },
        );

        expectTypeOf(result).resolves.toEqualTypeOf<mongo.ClientSession>();
        expect(await result).toBe(session);
        expect(session.inTransaction()).toBe(active);
    });

    it('should start a transaction on the connection without a session', async ({ expect }) => {
        await using client = new mongo.MongoClient('mongodb://localhost');
        const connection = new Mongoose().connection;
        vi.spyOn(connection, 'startSession').mockImplementation(async () => client.startSession());

        const result = await withMongooseTransaction(
            async (session) => session.inTransaction(),
            {
                connection,
                session: null,
            },
        );

        expect(result).toBe(true);
    });
});
