// Checks every GraphQL operation in src/ against the API's schema (../api/schema.graphql), and
// writes the types of their variables and results to src/api/__generated__/operations.ts, which
// `GraphQLRequest` (src/api/graphql.ts) looks up by operation name.
//
// Run by `npm run graphql`, and before lint and typecheck. The operations stay plain strings in
// the source: this finds each one and works out its text by following the constants it's built from.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildSchema,
  GraphQLError,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isObjectType,
  parse,
  typeFromAST,
  validate,
} from 'graphql';
import prettier from 'prettier';
import ts from 'typescript';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(APP, 'src');
const SCHEMA = path.join(APP, '../api/schema.graphql');
const OUTPUT = path.join(SRC, 'api/__generated__/operations.ts');

// Sent to SESLogin's API, whose schema isn't in this repo. They use `UncheckedGraphQLRequest`.
const OTHER_APIS = ['signin/api.ts', 'wifi/api.ts'];
// Built from a list only known when it runs, so its test checks it against the schema instead.
const TESTED = { TallySyncRecords: 'offline/__tests__/schema.test.ts' };

const OPERATION = /^\s*(?:query|mutation|subscription)\s+(\w+)\s*[({@]/;

class Problem extends Error {}

// ── Finding the operations ───────────────────────────────────────────────────

function where(node) {
  const file = node.getSourceFile();
  const { line } = file.getLineAndCharacterOfPosition(node.getStart());
  return `${path.relative(APP, file.fileName)}:${line + 1}`;
}

function unwrap(node) {
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    node = node.expression;
  }
  return node;
}

// Thrown when the text depends on something decided at runtime, to try each option in turn.
class Choice {
  constructor(key, options) {
    this.key = key;
    this.options = options;
  }
}

// The text of a string expression. `chosen` has what's been picked for each condition (by its
// source text) and each value with several possibilities, so two uses of one always agree.
function textOf(checker, node, chosen) {
  node = unwrap(node);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.reduce(
      (text, span) => text + textOf(checker, span.expression, chosen) + span.literal.text,
      node.head.text,
    );
  }
  if (ts.isConditionalExpression(node)) {
    const key = `${node.getSourceFile().fileName}: ${node.condition.getText()}`;
    if (!chosen.has(key)) throw new Choice(key, [true, false]);
    return textOf(checker, chosen.get(key) ? node.whenTrue : node.whenFalse, chosen);
  }
  if (ts.isIdentifier(node)) {
    let symbol = checker.getSymbolAtLocation(node);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const declaration = symbol?.valueDeclaration;
    if (
      declaration &&
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer &&
      declaration.parent.flags & ts.NodeFlags.Const
    ) {
      return textOf(checker, declaration.initializer, chosen);
    }
  }
  const type = checker.getTypeAtLocation(node);
  const options = type.isUnion() ? type.types : [type];
  if (!options.every((t) => t.isStringLiteral())) {
    throw new Problem(`${where(node)}: can't work out the value of \`${node.getText()}\` in this operation`);
  }
  if (options.length === 1) return options[0].value;
  const key = `${node.getSourceFile().fileName}: ${node.getText()}`;
  if (!chosen.has(key)) {
    throw new Choice(
      key,
      options.map((t) => t.value),
    );
  }
  return chosen.get(key);
}

// Every text the expression can have.
function textsOf(checker, node, chosen = new Map()) {
  try {
    return [textOf(checker, node, chosen)];
  } catch (e) {
    if (!(e instanceof Choice)) throw e;
    return e.options.flatMap((option) => textsOf(checker, node, new Map(chosen).set(e.key, option)));
  }
}

function findOperations(problems) {
  const configFile = path.join(APP, 'tsconfig.json');
  const config = ts.parseJsonConfigFileContent(ts.readConfigFile(configFile, ts.sys.readFile).config, ts.sys, APP);
  const files = config.fileNames.filter(
    (f) => f.startsWith(SRC + path.sep) && !/[\\/]__(tests|generated)__[\\/]|\.test\.tsx?$/.test(f),
  );
  const program = ts.createProgram(files, { ...config.options, noEmit: true });
  const checker = program.getTypeChecker();
  const found = [];
  const skipped = new Set();

  for (const fileName of files) {
    if (OTHER_APIS.includes(path.relative(SRC, fileName).replaceAll('\\', '/'))) continue;
    const visit = (node) => {
      const start = ts.isTemplateExpression(node) ? node.head.text : ts.isStringLiteralLike(node) ? node.text : '';
      const name = OPERATION.exec(start)?.[1];
      if (!name) return ts.forEachChild(node, visit);
      if (name in TESTED) return void skipped.add(name);
      try {
        found.push({ name, at: where(node), texts: textsOf(checker, node) });
      } catch (e) {
        if (!(e instanceof Problem)) throw e;
        problems.push(e.message);
      }
    };
    visit(program.getSourceFile(fileName));
  }
  for (const name of Object.keys(TESTED)) {
    if (!skipped.has(name)) problems.push(`${name} is listed in scripts/graphql-types.mjs but isn't in src/ any more`);
  }
  return found;
}

// ── Writing their types ──────────────────────────────────────────────────────

const SCALARS = { ID: 'string', String: 'string', Int: 'number', Float: 'number', Boolean: 'boolean' };

function createPrinter(schema) {
  // The enums and input types the operations use, by name.
  const named = new Map();

  function nameOf(type) {
    if (type.name in SCALARS) return SCALARS[type.name];
    if (named.has(type.name)) return type.name;
    if (isEnumType(type)) {
      const values = type.getValues().map((v) => `'${v.name}'`);
      named.set(type.name, values.join(' | '));
    } else if (isInputObjectType(type)) {
      named.set(type.name, ''); // first, as it may refer to itself
      const fields = Object.values(type.getFields());
      const shape = type.isOneOf
        ? fields.map((f) => `{ ${f.name}: ${nullable(f.type, input, false)} }`).join(' | ')
        : `{ ${fields.map((f) => inputField(f.name, f.type, f.defaultValue ?? f.default)).join(' ')} }`;
      named.set(type.name, shape);
    } else {
      throw new Problem(`scripts/graphql-types.mjs doesn't know the type ${type}`);
    }
    return type.name;
  }

  function nullable(type, inner, allowNull = true) {
    if (isNonNullType(type)) return nullable(type.ofType, inner, false);
    const text = isListType(type) ? `(${nullable(type.ofType, inner)})[]` : inner(type);
    return allowNull ? `${text} | null` : text;
  }

  const input = (type) => nameOf(type);

  // One that can be null, or has a default, can be left out.
  function inputField(name, type, defaultValue) {
    const optional = !isNonNullType(type) || defaultValue !== undefined;
    return `${name}${optional ? '?' : ''}: ${nullable(type, input)};`;
  }

  function selection(type, set) {
    if (!isObjectType(type)) throw new Problem(`scripts/graphql-types.mjs can't type a selection on ${type}`);
    // The same field can be asked for twice, with its selections merged.
    const fields = new Map();
    for (const node of set.selections) {
      if (node.kind !== 'Field' || node.directives?.length) {
        throw new Problem("scripts/graphql-types.mjs doesn't handle fragments or directives");
      }
      const key = node.alias?.value ?? node.name.value;
      const nested = fields.get(key)?.nested ?? [];
      fields.set(key, { name: node.name.value, nested: [...nested, ...(node.selectionSet?.selections ?? [])] });
    }
    const lines = [...fields].map(([key, { name, nested }]) => {
      if (name === '__typename') return `${key}: '${type.name}';`;
      const inner = (t) => (nested.length ? selection(t, { selections: nested }) : nameOf(t));
      return `${key}: ${nullable(type.getFields()[name].type, inner)};`;
    });
    return `{ ${lines.join(' ')} }`;
  }

  return {
    operation(document) {
      const [definition] = document.definitions;
      const root = schema.getRootType(definition.operation);
      const variables = (definition.variableDefinitions ?? []).map((v) =>
        inputField(v.variable.name.value, typeFromAST(schema, v.type), v.defaultValue),
      );
      return {
        variables: variables.length ? `{ ${variables.join(' ')} }` : 'Record<string, never>',
        result: selection(root, definition.selectionSet),
      };
    },
    named: () => [...named].sort(([a], [b]) => a.localeCompare(b)),
  };
}

// ── Main ─────────────────────────────────────────────────────────────────────

const problems = [];
const schema = buildSchema(readFileSync(SCHEMA, 'utf8'));
const printer = createPrinter(schema);
const operations = new Map();

for (const { name, at, texts } of findOperations(problems)) {
  // The types are looked up by name, and so are the exporter's metrics.
  if (operations.has(name)) {
    problems.push(`${at}: ${name} is already used at ${operations.get(name).at}`);
    continue;
  }
  const variants = [];
  for (const text of texts) {
    try {
      const document = parse(text);
      const errors = validate(schema, document);
      if (errors.length) problems.push(...errors.map((e) => `${at}: ${name}: ${e.message}`));
      else variants.push(printer.operation(document));
    } catch (e) {
      if (!(e instanceof GraphQLError || e instanceof Problem)) throw e;
      problems.push(`${at}: ${name}: ${e.message}`);
    }
  }
  operations.set(name, { at, variants });
}

if (problems.length) {
  console.error([...new Set(problems)].join('\n'));
  console.error(`\n${path.relative(APP, OUTPUT)} was not updated.`);
  process.exit(1);
}

const union = (variants, part) => [...new Set(variants.map((v) => v[part]))].join(' | ');
const source = `// Generated by scripts/graphql-types.mjs (npm run graphql). Don't edit.

${printer
  .named()
  .map(([name, type]) => `export type ${name} = ${type};`)
  .join('\n\n')}

// Each operation's variables and result, by its name.
export type Operations = {
${[...operations]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(
    ([name, { variants }]) =>
      `${name}: { variables: ${union(variants, 'variables')}; result: ${union(variants, 'result')} };`,
  )
  .join('\n')}
};
`;
const options = await prettier.resolveConfig(OUTPUT);
mkdirSync(path.dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, await prettier.format(source, { ...options, parser: 'typescript' }));
console.log(`Checked ${operations.size} GraphQL operations against the API's schema`);
