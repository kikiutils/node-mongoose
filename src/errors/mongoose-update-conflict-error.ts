/**
 * Thrown by `assertUpdateIfUnmodified` when the document was changed or deleted after the given `updatedAt`.
 */
export class MongooseUpdateConflictError extends Error {
    override name = 'MongooseUpdateConflictError';
}
