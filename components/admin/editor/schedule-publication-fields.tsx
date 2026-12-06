"use client"

import { Clock } from "lucide-react"
import { TIMEZONE_OPTIONS } from "@/lib/format"
import { Input } from "@/components/ui/input"

export interface SchedulePublicationFieldsProps {
  localDateTime: string
  timeZone: string
  onLocalDateTimeChange: (value: string) => void
  onTimeZoneChange: (value: string) => void
  message: string
  invalid: boolean
  legacyWarning?: string | null
}

export function SchedulePublicationFields({
  localDateTime,
  timeZone,
  onLocalDateTimeChange,
  onTimeZoneChange,
  message,
  invalid,
  legacyWarning,
}: SchedulePublicationFieldsProps) {
  const knownZone = TIMEZONE_OPTIONS.some((option) => option.value === timeZone)
  const groups = TIMEZONE_OPTIONS.reduce<Record<string, typeof TIMEZONE_OPTIONS>>((acc, option) => {
    const group = acc[option.group] ?? []
    group.push(option)
    acc[option.group] = group
    return acc
  }, {})

  return (
    <section aria-labelledby="schedule-heading" className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
          <Clock className="size-4" aria-hidden="true" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div>
            <h2 id="schedule-heading" className="text-sm font-medium text-foreground">
              Programación
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Elige la hora en tu zona. La guardamos como instante UTC y el cron la publica en el minuto
              siguiente. Si ese ciclo falla, el próximo la retoma sin cambiar la fecha de un artículo ya publicado.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
              Fecha y hora
              <Input
                type="datetime-local"
                value={localDateTime}
                onChange={(event) => onLocalDateTimeChange(event.target.value)}
                aria-invalid={invalid}
                required
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
              Zona horaria
              <select
                value={timeZone}
                onChange={(event) => onTimeZoneChange(event.target.value)}
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {!knownZone && <option value={timeZone}>{timeZone}</option>}
                {Object.entries(groups).map(([group, options]) => (
                  <optgroup key={group} label={group}>
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>

          {legacyWarning ? (
            <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">{legacyWarning}</p>
          ) : null}
          <p
            role={invalid ? "alert" : undefined}
            className={invalid ? "text-xs leading-relaxed text-destructive" : "text-xs leading-relaxed text-muted-foreground"}
          >
            {message}
          </p>
        </div>
      </div>
    </section>
  )
}
