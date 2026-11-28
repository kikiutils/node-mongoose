import { SchemaBuilder } from './shared';

export class DateSchemaBuilder<
    Props = { type: DateConstructor },
    Used extends string = never,
// A number default such as `Date.now` is cast to a date by Mongoose.
> extends SchemaBuilder<'date', Props, Used, NativeDate | number, NativeDate> {}

export function date() {
    return new DateSchemaBuilder({ type: Date });
}
