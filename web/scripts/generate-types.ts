/**
 * OpenAPI Type Generation
 * =======================
 * Fetches the FastAPI OpenAPI schema and generates TypeScript interfaces.
 *
 * Usage:
 *   npm run generate-types                          # Fetch from localhost:8000
 *   npx tsx scripts/generate-types.ts spec.json     # Read from saved file
 */

import { writeFileSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DEFAULT_URL = 'http://localhost:8000/openapi.json'
const OUTPUT_PATH = resolve(__dirname, '../src/types/generated.ts')

// =============================================================================
// TYPE RESOLUTION
// =============================================================================

type SchemaMap = Record<string, OpenAPISchema>

interface OpenAPISchema {
  type?: string
  format?: string
  enum?: (string | number)[]
  $ref?: string
  anyOf?: OpenAPISchema[]
  oneOf?: OpenAPISchema[]
  allOf?: OpenAPISchema[]
  items?: OpenAPISchema
  properties?: Record<string, OpenAPISchema>
  additionalProperties?: boolean | OpenAPISchema
  required?: string[]
  description?: string
  default?: unknown
  title?: string
  const?: unknown
}

/**
 * Convert an OpenAPI schema node to a TypeScript type string.
 */
function resolveType(schema: OpenAPISchema, schemas: SchemaMap, indent = ''): string {
  if (!schema) return 'unknown'

  // $ref → named type
  if (schema.$ref) {
    return schema.$ref.split('/').pop()!
  }

  // anyOf — Pydantic Optional pattern: [{type: X}, {type: "null"}]
  if (schema.anyOf) {
    const nonNull = schema.anyOf.filter(s => s.type !== 'null' && s.const !== null)
    const hasNull = schema.anyOf.some(s => s.type === 'null' || s.const === null)
    const types = nonNull.map(s => resolveType(s, schemas, indent))
    const resolved = types.length === 1 ? types[0] : types.join(' | ')
    return hasNull ? `${resolved} | null` : resolved
  }

  // oneOf
  if (schema.oneOf) {
    return schema.oneOf.map(s => resolveType(s, schemas, indent)).join(' | ')
  }

  // allOf (intersection)
  if (schema.allOf) {
    return schema.allOf.map(s => resolveType(s, schemas, indent)).join(' & ')
  }

  // enum → string literal union
  if (schema.enum) {
    return schema.enum
      .map(v => (typeof v === 'string' ? `'${v}'` : String(v)))
      .join(' | ')
  }

  // const → literal type
  if (schema.const !== undefined) {
    return typeof schema.const === 'string' ? `'${schema.const}'` : String(schema.const)
  }

  // Primitive types
  switch (schema.type) {
    case 'string':
      return 'string'
    case 'integer':
    case 'number':
      return 'number'
    case 'boolean':
      return 'boolean'
    case 'null':
      return 'null'
    case 'array':
      if (schema.items) {
        const itemType = resolveType(schema.items, schemas, indent)
        // Wrap union types in parens for array
        return itemType.includes(' | ') ? `(${itemType})[]` : `${itemType}[]`
      }
      return 'unknown[]'
    case 'object': {
      // Dict/Record types
      if (schema.additionalProperties) {
        if (
          schema.additionalProperties === true ||
          (typeof schema.additionalProperties === 'object' &&
            Object.keys(schema.additionalProperties).length === 0)
        ) {
          return 'Record<string, unknown>'
        }
        const valType = resolveType(schema.additionalProperties as OpenAPISchema, schemas, indent)
        return `Record<string, ${valType}>`
      }
      // Inline object with properties
      if (schema.properties) {
        const req = new Set(schema.required || [])
        const lines = Object.entries(schema.properties).map(([key, prop]) => {
          const opt = req.has(key) ? '' : '?'
          return `${indent}  ${key}${opt}: ${resolveType(prop, schemas, indent + '  ')}`
        })
        return `{\n${lines.join('\n')}\n${indent}}`
      }
      return 'Record<string, unknown>'
    }
    default:
      return 'unknown'
  }
}

// =============================================================================
// INTERFACE GENERATION
// =============================================================================

function generateSchema(name: string, schema: OpenAPISchema, schemas: SchemaMap): string {
  const lines: string[] = []

  // Description comment
  if (schema.description) {
    lines.push(`/** ${schema.description} */`)
  }

  // Enum → type alias of string literal union
  if (schema.enum) {
    const values = schema.enum
      .map(v => (typeof v === 'string' ? `'${v}'` : String(v)))
      .join(' | ')
    lines.push(`export type ${name} = ${values}`)
    return lines.join('\n') + '\n'
  }

  // Simple type alias (non-object)
  if (schema.type && schema.type !== 'object' && !schema.properties) {
    lines.push(`export type ${name} = ${resolveType(schema, schemas)}`)
    return lines.join('\n') + '\n'
  }

  // No properties and no allOf → plain type alias
  if (!schema.properties && !schema.allOf) {
    lines.push(`export type ${name} = ${resolveType(schema, schemas)}`)
    return lines.join('\n') + '\n'
  }

  // Merge allOf properties (e.g., base + extension)
  let properties: Record<string, OpenAPISchema> = {}
  const required = new Set<string>()

  if (schema.allOf) {
    for (const sub of schema.allOf) {
      if (sub.$ref) {
        const refName = sub.$ref.split('/').pop()!
        const refSchema = schemas[refName]
        if (refSchema?.properties) {
          properties = { ...properties, ...refSchema.properties }
          refSchema.required?.forEach((r: string) => required.add(r))
        }
      } else if (sub.properties) {
        properties = { ...properties, ...sub.properties }
        sub.required?.forEach((r: string) => required.add(r))
      }
    }
  } else {
    properties = schema.properties || {}
    schema.required?.forEach((r: string) => required.add(r))
  }

  lines.push(`export interface ${name} {`)

  for (const [key, prop] of Object.entries(properties)) {
    const opt = required.has(key) ? '' : '?'
    const type = resolveType(prop, schemas, '  ')
    if (prop.description) {
      lines.push(`  /** ${prop.description} */`)
    }
    lines.push(`  ${key}${opt}: ${type}`)
  }

  lines.push('}')
  return lines.join('\n') + '\n'
}

// =============================================================================
// MAIN
// =============================================================================

async function main() {
  const arg = process.argv[2]

  let spec: { components?: { schemas?: SchemaMap }; info?: { title?: string; version?: string } }

  if (arg && !arg.startsWith('http')) {
    // Read from file
    console.log(`Reading OpenAPI spec from ${arg}...`)
    const content = readFileSync(resolve(process.cwd(), arg), 'utf-8')
    spec = JSON.parse(content)
  } else {
    // Fetch from URL
    const url = arg || DEFAULT_URL
    console.log(`Fetching OpenAPI spec from ${url}...`)
    const res = await fetch(url)
    if (!res.ok) {
      console.error(`Failed to fetch: ${res.status} ${res.statusText}`)
      console.error('Make sure the backend is running with DEBUG=true')
      process.exit(1)
    }
    spec = await res.json()
  }

  const schemas = spec.components?.schemas || {}
  const schemaNames = Object.keys(schemas).sort()

  if (schemaNames.length === 0) {
    console.error('No schemas found in OpenAPI spec')
    process.exit(1)
  }

  console.log(`Found ${schemaNames.length} schemas`)

  // Build output
  const parts: string[] = [
    '// =============================================================================',
    '// AUTO-GENERATED FROM OPENAPI SPEC — DO NOT EDIT MANUALLY',
    `// Source: ${spec.info?.title ?? 'API'} v${spec.info?.version ?? '?'}`,
    `// Generated: ${new Date().toISOString().split('T')[0]}`,
    '// Regenerate: npm run generate-types',
    '// =============================================================================',
    '',
    '/* eslint-disable @typescript-eslint/no-empty-object-type */',
    '',
  ]

  for (const name of schemaNames) {
    parts.push(generateSchema(name, schemas[name], schemas))
  }

  writeFileSync(OUTPUT_PATH, parts.join('\n') + '\n')
  console.log(`\nGenerated ${schemaNames.length} types → src/types/generated.ts`)
  console.log(
    'Compare with src/types/index.ts and update imports as needed.'
  )
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
