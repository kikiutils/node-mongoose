import { Schema } from 'mongoose';

import { SchemaBuilder } from './shared';

export class MixedSchemaBuilder<
    Props = { type: typeof Schema.Types.Mixed },
    Used extends string = never,
> extends SchemaBuilder<'mixed', Props, Used, unknown> {}

export function mixed() {
    return new MixedSchemaBuilder({ type: Schema.Types.Mixed });
}
