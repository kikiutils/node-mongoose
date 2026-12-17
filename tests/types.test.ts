import type {
    GetLeanResultType,
    HydratedDocument,
    Model,
    QueryFilter,
    Types,
} from 'mongoose';
import {
    describe,
    expectTypeOf,
    it,
} from 'vitest';

import type {
    AnyBaseMongoosePaginateModel,
    AnyMongooseModel,
    BaseMongooseDocType,
    BaseMongooseHydratedDocument,
    BaseMongoosePaginateModel,
} from '../src/types';
import type { DataToBaseMongooseDocType } from '../src/types/data';

describe('document _id types', () => {
    it('should default to a required ObjectId without exposing the data id', () => {
        type Doc = BaseMongooseDocType<{ id: string; name: string }>;
        expectTypeOf<Doc['_id']>().toEqualTypeOf<Types.ObjectId>();
        expectTypeOf<Doc>().toExtend<{ _id: Types.ObjectId }>();
        expectTypeOf<Doc>().not.toHaveProperty('id');
        expectTypeOf<Doc['createdAt']>().toEqualTypeOf<Date>();
        expectTypeOf<Doc['updatedAt']>().toEqualTypeOf<Date>();
    });

    it('should preserve explicitly declared string, number and UUID ids', () => {
        expectTypeOf<BaseMongooseDocType<{ _id: string }>['_id']>().toEqualTypeOf<string>();
        expectTypeOf<BaseMongooseDocType<{ _id: number }>['_id']>().toEqualTypeOf<number>();
        expectTypeOf<BaseMongooseDocType<{ _id: Types.UUID }>['_id']>().toEqualTypeOf<Types.UUID>();
    });

    it('should make an optional custom id required for persisted documents', () => {
        type Doc = BaseMongooseDocType<{ _id?: string }>;
        expectTypeOf<Doc['_id']>().toEqualTypeOf<string>();
        expectTypeOf<Doc>().toExtend<{ _id: string }>();
    });

    it('should omit _id when disabled, even if the input declares one', () => {
        type Child = BaseMongooseDocType<{ name: string }, false, false, false>;
        type CustomChild = BaseMongooseDocType<{ _id: string; name: string }, false, false, false>;
        expectTypeOf<Child>().toEqualTypeOf<{ name: string }>();
        expectTypeOf<CustomChild>().toEqualTypeOf<{ name: string }>();
    });

    it('should not recursively add or change ids on nested objects or arrays', () => {
        type Child = BaseMongooseDocType<{ name: string }, false, false, false>;
        interface Fields {
            child: Child;
            children: Array<BaseMongooseDocType<{ _id: number }, false, false>>;
            metadata: { label: string };
        }

        type Doc = BaseMongooseDocType<Fields>;
        expectTypeOf<Doc['child']>().toEqualTypeOf<Child>();
        expectTypeOf<Doc['children'][number]['_id']>().toEqualTypeOf<number>();
        expectTypeOf<Doc['metadata']>().not.toHaveProperty('_id');
    });

    it('should keep timestamp options independent of the id option', () => {
        type Doc = BaseMongooseDocType<{ name: string }, false, false>;
        expectTypeOf<Doc['_id']>().toEqualTypeOf<Types.ObjectId>();
        expectTypeOf<Doc>().not.toHaveProperty('createdAt');
        expectTypeOf<Doc>().not.toHaveProperty('updatedAt');
        type NoId = BaseMongooseDocType<{ name: string }, true, false, false>;
        expectTypeOf<NoId['createdAt']>().toEqualTypeOf<Date>();
        expectTypeOf<NoId>().not.toHaveProperty('_id');
        expectTypeOf<NoId>().not.toHaveProperty('updatedAt');
    });

    it('should add an id while preserving data field conversions', () => {
        type Doc = DataToBaseMongooseDocType<
            { createdAt: string; id: string; owner: string; sentAt: string; updatedAt: string },
            'owner',
            'sentAt'
        >;

        expectTypeOf<Doc['_id']>().toEqualTypeOf<Types.ObjectId>();
        expectTypeOf<Doc['owner']>().toEqualTypeOf<Types.ObjectId>();
        expectTypeOf<Doc['sentAt']>().toEqualTypeOf<Date>();
        expectTypeOf<Doc['createdAt']>().toEqualTypeOf<Date>();
        expectTypeOf<Doc>().not.toHaveProperty('id');
    });

    it('should keep an explicit undefined on converted optional fields', () => {
        type Doc = DataToBaseMongooseDocType<
            { id: string; owner?: string; ownerOrUndefined?: string | undefined; sentAt?: string | undefined },
            'owner' | 'ownerOrUndefined',
            'sentAt'
        >;

        expectTypeOf<Pick<Doc, 'owner' | 'ownerOrUndefined' | 'sentAt'>>().toEqualTypeOf<{
            owner?: Types.ObjectId;
            ownerOrUndefined?: Types.ObjectId | undefined;
            sentAt?: Date | undefined;
        }>();
    });

    it('should infer timestamp fields from the data type by default', () => {
        type WithoutTimestamps = DataToBaseMongooseDocType<{ name: string }>;
        type CreatedOnly = DataToBaseMongooseDocType<{ createdAt: string; name: string }>;
        expectTypeOf<WithoutTimestamps>().not.toHaveProperty('createdAt');
        expectTypeOf<WithoutTimestamps>().not.toHaveProperty('updatedAt');
        expectTypeOf<CreatedOnly['createdAt']>().toEqualTypeOf<Date>();
        expectTypeOf<CreatedOnly>().not.toHaveProperty('updatedAt');
        expectTypeOf<DataToBaseMongooseDocType<{ createdAt?: string }>['createdAt']>().toEqualTypeOf<Date>();
    });

    it('should support custom and disabled ids in data conversions', () => {
        type Custom = DataToBaseMongooseDocType<{ _id: string; id: string }>;
        type Child = DataToBaseMongooseDocType<{ _id: number; name: string }, never, never, false, false, false>;
        expectTypeOf<Custom['_id']>().toEqualTypeOf<string>();
        expectTypeOf<Child>().toEqualTypeOf<{ name: string }>();
    });

    it('should provide ids to lean result types without relying on mongoose to add them', () => {
        type Doc = BaseMongooseDocType<{ name: string }>;
        type Lean = GetLeanResultType<Doc, HydratedDocument<Doc>, 'findOne'>;
        type Custom = BaseMongooseDocType<{ _id: string }>;
        type CustomLean = GetLeanResultType<Custom, HydratedDocument<Custom>, 'findOne'>;
        expectTypeOf<Lean['_id']>().toEqualTypeOf<Types.ObjectId>();
        expectTypeOf<CustomLean['_id']>().toEqualTypeOf<string>();
    });
});

describe('assertion method types', () => {
    interface Doc {
        name: string;
    }

    interface Methods {
        rename: (name: string) => void;
    }

    type BuiltModel = BaseMongoosePaginateModel<Doc, Methods>;

    it('should expose assertion statics only on built models', () => {
        expectTypeOf<BuiltModel>().toHaveProperty('assertUpdateOneSuccess');
        expectTypeOf<BuiltModel>().toHaveProperty('assertUpdateManySuccess');
        expectTypeOf<Model<Doc>>().not.toHaveProperty('assertUpdateOneSuccess');
        expectTypeOf<Model<Doc>>().not.toHaveProperty('assertUpdateManySuccess');
    });

    it('should expose the document assertion on built model documents only', () => {
        type Created = InstanceType<BuiltModel>;
        type Found = NonNullable<Awaited<ReturnType<BuiltModel['findOne']>>>;
        type Paginated = Awaited<ReturnType<BuiltModel['paginate']>>['docs'][number];
        expectTypeOf<Created>().toHaveProperty('assertUpdateSuccess');
        expectTypeOf<Created>().toHaveProperty('assertUpdateIfUnmodified');
        expectTypeOf<Created>().toHaveProperty('updateIfUnmodified');
        expectTypeOf<Created>().toHaveProperty('rename');
        expectTypeOf<Found>().toHaveProperty('assertUpdateSuccess');
        expectTypeOf<Paginated>().toHaveProperty('assertUpdateSuccess');
        expectTypeOf<BaseMongooseHydratedDocument<Doc, Methods>>().toHaveProperty('assertUpdateSuccess');
        expectTypeOf<BaseMongooseHydratedDocument<Doc, Methods>>().toHaveProperty('rename');
        expectTypeOf<HydratedDocument<Doc>>().not.toHaveProperty('assertUpdateSuccess');
    });

    it('should expose the document assertion on query pagination results', () => {
        const paginateDocs = async (TestModel: BuiltModel) => (await TestModel.find().paginate()).docs;
        expectTypeOf(paginateDocs).returns.resolves.items.toHaveProperty('assertUpdateSuccess');
    });

    it('should infer lean results from model and query pagination options', () => {
        const withId = async (model: BuiltModel) => (await model.paginate(
            {},
            {
                lean: true,
                leanWithId: true,
            },
        )).docs;

        const withoutId = async (model: BuiltModel) => (await model.find().paginate({
            lean: true,
            leanWithId: false,
        })).docs;

        expectTypeOf(withId).returns.resolves.items.toEqualTypeOf<Doc & { id: string }>();
        expectTypeOf(withoutId).returns.resolves.items.toExtend<Doc>();
        expectTypeOf(withoutId).returns.resolves.items.not.toHaveProperty('id');
        expectTypeOf(withoutId).returns.resolves.items.not.toHaveProperty('rename');
    });

    it('should preserve the explicit row type for a lean projection', () => {
        interface Row {
            _id: Types.ObjectId;
        }

        const options = {
            lean: true,
            leanWithId: false,
            select: '_id',
        } as const;

        const project = async (model: BuiltModel) => (await model.paginate<Row, typeof options>({}, options)).docs;
        expectTypeOf(project).returns.resolves.items.toEqualTypeOf<Row>();
    });

    it('should type update queries with the raw document type', () => {
        type Update = Parameters<BaseMongooseHydratedDocument<Doc>['assertUpdateSuccess']>[0];
        expectTypeOf<{ $set: { name: string } }>().toExtend<Update>();
        expectTypeOf<Parameters<BuiltModel['assertUpdateOneSuccess']>[0]>().toEqualTypeOf<QueryFilter<Doc>>();
    });
});

describe('any-model types', () => {
    interface Doc {
        name: string;
    }

    interface Methods {
        rename: (name: string) => void;
    }

    interface QueryHelpers {
        byName: (name: string) => unknown;
    }

    type BuiltModel = BaseMongoosePaginateModel<Doc, Methods, QueryHelpers>;
    type PlainModel = Model<Doc, QueryHelpers, Methods, { label: string }>;

    it('should accept models with custom type parameters', () => {
        expectTypeOf<BuiltModel>().toExtend<AnyBaseMongoosePaginateModel>();
        expectTypeOf<PlainModel>().toExtend<AnyMongooseModel>();
    });
});
