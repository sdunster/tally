import { readFileSync } from 'node:fs';
import path from 'node:path';

import { buildSchema, parse, validate } from 'graphql';

import { recordsQuery } from '../api';
import { ALL_TYPES } from '../registry';

// The sync's query is put together when it runs, so `npm run graphql` can't check it like the rest.
describe('recordsQuery', () => {
  const schema = buildSchema(readFileSync(path.join(__dirname, '../../../../api/schema.graphql'), 'utf8'));

  it.each([...ALL_TYPES.map((t) => [t]), ALL_TYPES])('fits the API’s schema for %s', (...types) => {
    expect(validate(schema, parse(recordsQuery(types)))).toEqual([]);
  });
});
