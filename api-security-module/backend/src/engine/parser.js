import yaml from 'yaml';

export class Parser {
    constructor() {
        this.endpoints = [];
        this.securitySchemes = {};
    }

    parseOpenAPI(content, format = 'json') {
        const spec = format === 'yaml' ? yaml.parse(content) : JSON.parse(content);
        
        if (!spec.openapi || !spec.openapi.startsWith('3.')) {
            throw new Error('Unsupported OpenAPI version. Expected 3.x');
        }

        this.securitySchemes = spec.components?.securitySchemes || {};

        if (spec.paths) {
            for (const [path, methods] of Object.entries(spec.paths)) {
                for (const [method, details] of Object.entries(methods)) {
                    if (['get', 'post', 'put', 'delete', 'patch'].includes(method.toLowerCase())) {
                        this.endpoints.push({
                            path,
                            method: method.toUpperCase(),
                            auth: details.security || spec.security || [],
                            parameters: details.parameters || [],
                            requestBody: details.requestBody || null,
                            responses: details.responses || {}
                        });
                    }
                }
            }
        }
        return this.endpoints;
    }

    parsePostman(content) {
        const collection = typeof content === 'string' ? JSON.parse(content) : content;
        
        if (!collection.info || !collection.info.schema.includes('v2.1.0')) {
            throw new Error('Unsupported Postman Collection version. Expected v2.1.0');
        }

        const extractItems = (items) => {
            for (const item of items) {
                if (item.item) {
                    extractItems(item.item);
                } else if (item.request) {
                    const req = item.request;
                    const path = '/' + (req.url?.path ? req.url.path.join('/') : '');
                    
                    const parameters = [];
                    if (req.url?.query) {
                        req.url.query.forEach(q => {
                            parameters.push({ in: 'query', name: q.key, required: true, schema: { type: 'string' } });
                        });
                    }

                    this.endpoints.push({
                        path,
                        method: req.method.toUpperCase(),
                        auth: req.auth ? [req.auth] : [],
                        parameters,
                        requestBody: req.body || null,
                        responses: item.response || []
                    });
                }
            }
        };

        extractItems(collection.item || []);
        return this.endpoints;
    }

    generateTestMatrix(endpoint) {
        const tests = [];
        
        // Baseline test (Valid)
        tests.push({ type: 'baseline', description: 'Expected baseline request', payload: this._generateBaselinePayload(endpoint) });

        // Boundary tests for parameters
        if (endpoint.parameters && endpoint.parameters.length > 0) {
            endpoint.parameters.forEach(param => {
                tests.push({
                    type: 'boundary',
                    description: `Boundary string length for ${param.name}`,
                    mutations: { [param.name]: 'A'.repeat(10000) }
                });
                tests.push({
                    type: 'type-coercion',
                    description: `Type coercion array for ${param.name}`,
                    mutations: { [param.name]: [] }
                });
                tests.push({
                    type: 'type-coercion',
                    description: `Type coercion object for ${param.name}`,
                    mutations: { [param.name]: {} }
                });
                tests.push({
                    type: 'negative',
                    description: `Negative test missing required ${param.name}`,
                    mutations: { [param.name]: undefined } // undefined to omit
                });
            });
        }

        // Schema validation tests for requestBody
        if (endpoint.requestBody) {
            tests.push({
                type: 'schema-validation',
                description: 'Invalid JSON body',
                payload: '{ invalidJson: }'
            });
            tests.push({
                type: 'schema-validation',
                description: 'Unexpected data types in JSON body',
                payload: { unexpectedInt: 12345, unexpectedBool: true }
            });
        }

        return tests;
    }

    _generateBaselinePayload(endpoint) {
        // Generates a mock baseline payload based on schema
        // simplified for implementation
        return {};
    }
}
