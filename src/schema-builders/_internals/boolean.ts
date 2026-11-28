import { SchemaBuilder } from './shared';

export class BooleanSchemaBuilder<
    Props = { type: BooleanConstructor },
    Used extends string = never,
> extends SchemaBuilder<'boolean', Props, Used, boolean> {}

export function boolean() {
    return new BooleanSchemaBuilder({ type: Boolean });
}
