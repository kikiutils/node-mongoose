import type { Connection } from 'mongoose';
import type { UnknownRecord } from 'type-fest';

import type {
    BeforeMongooseModelBuildHook,
    CustomMongooseOptions,
} from './options';

export const beforeModelBuildHooks: BeforeMongooseModelBuildHook[] = [];
export const customMongooseOptions: CustomMongooseOptions = {};
export const mongooseConnectionState: { defaultConnection?: Connection } = {};

export const isNonNullObject = (value: unknown): value is UnknownRecord => value !== null && typeof value === 'object';

const exponentNotationPattern = /^([-+]?)(\d+)(?:\.(\d+))?e([-+]\d+)$/i;

/**
 * Expand BSON exponent notation as text to preserve Decimal128 precision, signed zero and trailing zeros.
 */
export function decimal128ToPlainString(value: { toString: () => string }) {
    const text = value.toString();
    const match = exponentNotationPattern.exec(text);
    if (!match) return text;
    const [
        , sign = '',
        integerDigits = '',
        fractionDigits = '',
        exponent = '0',
    ] = match;

    const digits = integerDigits + fractionDigits;
    const pointIndex = integerDigits.length + Number(exponent);
    if (pointIndex <= 0) return `${sign}0.${'0'.repeat(-pointIndex)}${digits}`;
    const integerPart = digits.padEnd(pointIndex, '0').slice(0, pointIndex).replace(/^0+(?=\d)/, '');
    const fractionPart = digits.slice(pointIndex);
    return `${sign}${integerPart}${fractionPart ? `.${fractionPart}` : ''}`;
}
