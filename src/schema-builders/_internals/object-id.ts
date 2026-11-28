import { Schema } from 'mongoose';
import type { Types } from 'mongoose';

import { SchemaBuilder } from './shared';

export class ObjectIdSchemaBuilder<
    Props = { type: typeof Schema.Types.ObjectId },
    Used extends string = never,
> extends SchemaBuilder<'objectId', Props, Used, Types.ObjectId> {}

export function objectId() {
    return new ObjectIdSchemaBuilder({ type: Schema.Types.ObjectId });
}
