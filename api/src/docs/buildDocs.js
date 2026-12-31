const error = { $ref: '#/components/responses/Error' };

const TYPES = { string: 'string', number: 'number', boolean: 'boolean', array: 'array', object: 'object' };

function toSchema(schema) {
  const { keys = {} } = schema.describe();
  const required = Object.keys(keys).filter((name) => keys[name].flags?.presence === 'required');
  return {
    type: 'object',
    additionalProperties: false,
    properties: Object.fromEntries(
      Object.entries(keys).map(([name, rule]) => [
        name,
        {
          type: TYPES[rule.type] || 'string',
          ...(rule.allow && rule.flags?.only ? { enum: rule.allow } : {}),
        },
      ]),
    ),
    ...(required.length > 0 ? { required } : {}),
  };
}

function parameters(schema, place) {
  if (!schema) return [];
  const { properties, required = [] } = toSchema(schema);
  return Object.entries(properties).map(([name, type]) => ({
    name,
    in: place,
    required: place === 'path' || required.includes(name),
    schema: type,
  }));
}

export function buildDocs(routes, version) {
  const paths = {};
  for (const route of routes) {
    const address = route.path.replace(/:(\w+)/g, '{$1}');
    const list = [...parameters(route.params, 'path'), ...parameters(route.query, 'query')];
    const body =
      route.takes === 'jpeg'
        ? { 'image/jpeg': { schema: { type: 'string', format: 'binary' } } }
        : route.body && { 'application/json': { schema: toSchema(route.body) } };
    paths[address] = {
      ...paths[address],
      [route.method.toLowerCase()]: {
        summary: route.summary,
        'x-access': route.access,
        security: route.access === 'public' ? [] : [{ signIn: [] }],
        ...(list.length > 0 ? { parameters: list } : {}),
        ...(body ? { requestBody: { required: true, content: body } } : {}),
        responses: { [route.status || 200]: { description: 'Done' }, default: error },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'ChopMore API',
      version,
      description:
        'Money is in kobo. Every error has the shape { errorCode, message }. Written by npm run docs.',
    },
    paths,
    components: {
      securitySchemes: { signIn: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      responses: {
        Error: {
          description: 'Something was not right',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['errorCode', 'message'],
                properties: { errorCode: { type: 'string' }, message: { type: 'string' } },
              },
            },
          },
        },
      },
    },
  };
}
