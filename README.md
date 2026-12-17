# @kikiutils/mongoose

[![npm version][npm-version-src]][npm-version-href]
[![npm downloads][npm-downloads-src]][npm-downloads-href]
[![Node.js][node-src]][node-href]
[![codecov][codecov-src]][codecov-href]
[![License][license-src]][license-href]

Typed Mongoose schema builders and a `buildMongooseModel` that applies pagination, JSON normalization, lean Decimal128-to-string conversion and update assertions, plus connection, transaction and duplicate-key helpers. ESM only.

- [✨ Release Notes](./CHANGELOG.md)

## Installation

```bash
pnpm add @kikiutils/mongoose mongoose
```

`mongoose` is a peer dependency (`^9.13.5`).

## Configuration

Models built without an explicit `connection` share a default connection, created on first use from the `MONGODB_URI` environment variable. Its options must be set before that:

```typescript
import { setCustomMongooseOptions } from '@kikiutils/mongoose/options';

setCustomMongooseOptions('defaultConnectionOptions', { maxPoolSize: 10 });
```

## License

[MIT License](./LICENSE)

<!-- Badges -->
[npm-version-href]: https://npmjs.com/package/@kikiutils/mongoose
[npm-version-src]: https://img.shields.io/npm/v/@kikiutils/mongoose/latest.svg?colorA=18181b&colorB=28cf8d&style=flat

[npm-downloads-href]: https://npmjs.com/package/@kikiutils/mongoose
[npm-downloads-src]: https://img.shields.io/npm/dm/@kikiutils/mongoose.svg?colorA=18181b&colorB=28cf8d&style=flat

[node-href]: ./package.json
[node-src]: https://img.shields.io/node/v/@kikiutils/mongoose?colorA=18181b&colorB=28cf8d&style=flat

[codecov-href]: https://codecov.io/gh/kikiutils/node-mongoose
[codecov-src]: https://codecov.io/gh/kikiutils/node-mongoose/graph/badge.svg

[license-href]: https://github.com/kikiutils/node-mongoose/blob/main/LICENSE
[license-src]: https://img.shields.io/github/license/kikiutils/node-mongoose?colorA=18181b&colorB=28cf8d&style=flat
