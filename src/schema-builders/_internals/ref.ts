import { Schema } from 'mongoose';
import type { Types } from 'mongoose';

import { SchemaBuilder } from './shared';

export class RefSchemaBuilder<Props, Used extends string = never> extends SchemaBuilder<
    'ref',
    Props,
    Used,
    Types.ObjectId
> {}

export function ref<const T extends string>(modelName: T) {
    return new RefSchemaBuilder<{ ref: T; type: typeof Schema.Types.ObjectId }>({
        ref: modelName,
        type: Schema.Types.ObjectId,
    });
}
