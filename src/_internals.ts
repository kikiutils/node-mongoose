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
 * `Decimal128#toString()` switches to exponent notation (`1E-8`, `0E-8`) when the adjusted exponent is below -6, as the
 * BSON Decimal128 spec requires. This moves the decimal point instead, keeping the sign and the number of decimal
 * places, and returns every other value unchanged so trailing zeros such as `12.30` are kept.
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
