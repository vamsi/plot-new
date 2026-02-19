import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { ConfigField } from '@/types'

interface ConfigFormRendererProps {
  schema: ConfigField[]
  values: Record<string, unknown>
  onChange: (key: string, value: unknown) => void
}

export function ConfigFormRenderer({ schema, values, onChange }: ConfigFormRendererProps) {
  return (
    <div className="space-y-4">
      {schema.map((field) => (
        <div key={field.key} className="space-y-1.5">
          <Label htmlFor={`config-${field.key}`} className="text-sm font-medium">
            {field.label}
            {field.required && <span className="text-destructive ml-1">*</span>}
          </Label>

          {field.type === 'boolean' ? (
            <div className="flex items-center gap-2">
              <Switch
                id={`config-${field.key}`}
                checked={values[field.key] === true || values[field.key] === 'true'}
                onCheckedChange={(checked) => onChange(field.key, checked)}
              />
              <span className="text-sm text-muted-foreground">
                {values[field.key] ? 'Enabled' : 'Disabled'}
              </span>
            </div>
          ) : field.type === 'number' ? (
            <Input
              id={`config-${field.key}`}
              type="number"
              placeholder={field.placeholder}
              value={String(values[field.key] ?? field.default ?? '')}
              onChange={(e) => onChange(field.key, e.target.value ? Number(e.target.value) : undefined)}
            />
          ) : field.type === 'select' ? (
            <select
              id={`config-${field.key}`}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={String(values[field.key] ?? field.default ?? '')}
              onChange={(e) => onChange(field.key, e.target.value)}
            >
              <option value="">Select...</option>
              {field.options?.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ) : field.type === 'multi_select' ? (
            <div className="space-y-1">
              {field.options?.map((opt) => {
                const selected = Array.isArray(values[field.key])
                  ? (values[field.key] as string[]).includes(opt.value)
                  : false
                return (
                  <label key={opt.value} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={(e) => {
                        const current = Array.isArray(values[field.key])
                          ? (values[field.key] as string[])
                          : []
                        const next = e.target.checked
                          ? [...current, opt.value]
                          : current.filter((v) => v !== opt.value)
                        onChange(field.key, next)
                      }}
                      className="rounded border-input"
                    />
                    {opt.label}
                  </label>
                )
              })}
            </div>
          ) : (
            <Input
              id={`config-${field.key}`}
              type="text"
              placeholder={field.placeholder}
              value={String(values[field.key] ?? field.default ?? '')}
              onChange={(e) => onChange(field.key, e.target.value)}
            />
          )}
        </div>
      ))}
    </div>
  )
}
