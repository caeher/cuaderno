/**
 * Publicación programada.
 *
 * `scheduledFor` es un instante UTC canónico (`YYYY-MM-DDTHH:mm:ss.sssZ`).
 * La UI convierte la hora de pared y la zona IANA antes de guardarla.
 * Un cron interno publica lotes acotados; repetir la ejecución no vuelve
 * a escribir `publishedAt` de un artículo que ya se publicó.
 */

export const SCHEDULED_PUBLICATION_LIMITS = {
  batchSize: 25,
  scanLimit: 200,
  intervalMinutes: 1,
} as const

export type PostScheduleStatus = "draft" | "published" | "scheduled"

export type ScheduleInputError = "missing_instant" | "invalid_instant" | "invalid_timezone"

export type ZonedLocalError = "invalid_local" | "invalid_timezone" | "nonexistent" | "ambiguous"

export type ScheduleSkipReason =
  | "deleted"
  | "already_published"
  | "not_scheduled"
  | "missing_schedule"
  | "invalid_schedule"
  | "future"

export type PublishDecision =
  | { action: "skip"; reason: ScheduleSkipReason }
  | {
      action: "publish"
      status: "published"
      publishedAt: string
      updatedAt: string
    }

const INSTANT_WITH_ZONE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

export function scheduledWriteErrorMessage(error: ScheduleInputError): string {
  switch (error) {
    case "missing_instant":
      return "Indica la fecha y la hora de publicación."
    case "invalid_instant":
      return "La fecha programada debe ser un instante UTC válido."
    case "invalid_timezone":
      return "La zona horaria seleccionada no es válida."
    default: {
      const exhaustive: never = error
      return exhaustive
    }
  }
}

export function zonedLocalErrorMessage(error: ZonedLocalError): string {
  switch (error) {
    case "invalid_local":
      return "Indica una fecha y una hora válidas."
    case "invalid_timezone":
      return "Selecciona una zona horaria válida."
    case "nonexistent":
      return "Esa hora no existe en la zona elegida por el cambio de horario."
    case "ambiguous":
      return "Esa hora ocurre dos veces por el cambio de horario. Elige el otro lado del cambio."
    default: {
      const exhaustive: never = error
      return exhaustive
    }
  }
}

export function isValidTimeZone(timeZone: string): boolean {
  const trimmed = timeZone.trim()
  if (!trimmed || trimmed.length > 100) return false
  try {
    Intl.DateTimeFormat("en-US", { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

export function canonicalizeUtcInstant(value: string): string | null {
  const match = INSTANT_WITH_ZONE.exec(value.trim())
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6] ?? "0")
  const fraction = match[7] ?? "0"
  const zone = match[8] ?? ""
  const millisecond = Number(fraction.padEnd(3, "0"))
  if (!isRealCalendar(year, month, day, hour, minute, second, millisecond)) return null

  let offsetMinutes = 0
  if (zone !== "Z") {
    const sign = zone.startsWith("-") ? -1 : 1
    const [offsetHour, offsetMinute] = zone.slice(1).split(":")
    const parsedHour = Number(offsetHour)
    const parsedMinute = Number(offsetMinute)
    if (parsedHour > 23 || parsedMinute > 59) return null
    offsetMinutes = sign * (parsedHour * 60 + parsedMinute)
  }

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second, millisecond) - offsetMinutes * 60_000
  const instant = new Date(utcMs)
  if (Number.isNaN(instant.getTime())) return null
  return instant.toISOString()
}

export function parseScheduledPublication(input: {
  scheduledFor?: string | null
  scheduledTimeZone?: string | null
}):
  | { ok: true; scheduledFor: string; scheduledTimeZone?: string }
  | { ok: false; error: ScheduleInputError } {
  if (input.scheduledFor == null || input.scheduledFor.trim() === "") {
    return { ok: false, error: "missing_instant" }
  }

  const scheduledFor = canonicalizeUtcInstant(input.scheduledFor)
  if (!scheduledFor) return { ok: false, error: "invalid_instant" }

  const rawZone = input.scheduledTimeZone?.trim() ?? ""
  if (!rawZone) return { ok: true, scheduledFor }
  if (!isValidTimeZone(rawZone)) return { ok: false, error: "invalid_timezone" }
  return { ok: true, scheduledFor, scheduledTimeZone: rawZone }
}

export type ResolvedSchedule =
  | { ok: true; action: "clear" }
  | { ok: true; action: "set"; scheduledFor: string; scheduledTimeZone?: string }
  | { ok: false; error: ScheduleInputError }

export function resolveScheduleForStatus(
  status: PostScheduleStatus,
  scheduledFor: string | null | undefined,
  scheduledTimeZone: string | null | undefined
): ResolvedSchedule {
  switch (status) {
    case "draft":
    case "published":
      return { ok: true, action: "clear" }
    case "scheduled": {
      const parsed = parseScheduledPublication({ scheduledFor, scheduledTimeZone })
      if (!parsed.ok) return parsed
      return {
        ok: true,
        action: "set",
        scheduledFor: parsed.scheduledFor,
        ...(parsed.scheduledTimeZone ? { scheduledTimeZone: parsed.scheduledTimeZone } : {}),
      }
    }
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export function zonedLocalToUtcInstant(
  localDateTime: string,
  timeZone: string
): { ok: true; utcInstant: string } | { ok: false; reason: ZonedLocalError } {
  if (!isValidTimeZone(timeZone)) return { ok: false, reason: "invalid_timezone" }

  const match = LOCAL_DATE_TIME.exec(localDateTime.trim())
  if (!match) return { ok: false, reason: "invalid_local" }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  if (!isRealCalendar(year, month, day, hour, minute, 0, 0)) {
    return { ok: false, reason: "invalid_local" }
  }

  const instants = candidateInstants(year, month, day, hour, minute, timeZone.trim())
  if (instants.length === 0) return { ok: false, reason: "nonexistent" }
  if (instants.length > 1) return { ok: false, reason: "ambiguous" }

  const instant = instants[0]
  if (instant === undefined) return { ok: false, reason: "nonexistent" }
  return { ok: true, utcInstant: new Date(instant).toISOString() }
}

export function utcInstantToZonedLocal(utcInstant: string, timeZone: string): string | null {
  const canonical = canonicalizeUtcInstant(utcInstant)
  if (!canonical || !isValidTimeZone(timeZone)) return null
  const parts = zonedParts(new Date(canonical), timeZone.trim())
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

export function formatScheduledPublication(utcInstant: string, timeZone: string): string | null {
  const canonical = canonicalizeUtcInstant(utcInstant)
  if (!canonical || !isValidTimeZone(timeZone)) return null
  const date = new Date(canonical)
  const zone = timeZone.trim()
  const local = new Intl.DateTimeFormat("es-ES", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
  const offset =
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "shortOffset",
      hour: "2-digit",
    })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? zone

  return `Se publicará el ${local} (${zone}, ${offset}). Instante UTC: ${canonical}.`
}

export function editorialPublishedAt(nowIso: string): string {
  const canonical = canonicalizeUtcInstant(nowIso)
  if (!canonical) {
    throw new Error("El reloj de publicación programada no es un instante UTC válido.")
  }
  return canonical.slice(0, 10)
}

export function decideScheduledPublication(
  post: {
    status: PostScheduleStatus
    scheduledFor?: string | null
    publishedAt?: string | null
  } | null,
  nowIso: string
): PublishDecision {
  const now = canonicalizeUtcInstant(nowIso)
  if (!now) {
    throw new Error("El reloj de publicación programada no es un instante UTC válido.")
  }
  if (!post) return { action: "skip", reason: "deleted" }

  switch (post.status) {
    case "published":
      return { action: "skip", reason: "already_published" }
    case "draft":
      return { action: "skip", reason: "not_scheduled" }
    case "scheduled":
      break
    default: {
      const exhaustive: never = post.status
      return exhaustive
    }
  }

  if (post.scheduledFor == null || post.scheduledFor.trim() === "") {
    return { action: "skip", reason: "missing_schedule" }
  }
  const scheduledFor = canonicalizeUtcInstant(post.scheduledFor)
  if (!scheduledFor) return { action: "skip", reason: "invalid_schedule" }
  if (scheduledFor > now) return { action: "skip", reason: "future" }

  const existingPublishedAt = post.publishedAt?.trim() ?? ""
  return {
    action: "publish",
    status: "published",
    publishedAt: existingPublishedAt || editorialPublishedAt(now),
    updatedAt: now,
  }
}

function isRealCalendar(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond: number
): boolean {
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59 ||
    millisecond < 0 ||
    millisecond > 999
  ) {
    return false
  }

  const probe = new Date(Date.UTC(year, month - 1, day, hour, minute, second, millisecond))
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day &&
    probe.getUTCHours() === hour &&
    probe.getUTCMinutes() === minute &&
    probe.getUTCSeconds() === second &&
    probe.getUTCMilliseconds() === millisecond
  )
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0")
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
  const map: Record<string, string> = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value
  }
  let hour = Number(map.hour)
  if (hour === 24) hour = 0
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
  }
}

function candidateInstants(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): number[] {
  const naive = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  const offsets = new Set<number>()
  for (let deltaHours = -14; deltaHours <= 14; deltaHours += 1) {
    offsets.add(timeZoneOffsetMs(new Date(naive + deltaHours * 3_600_000), timeZone))
  }

  const matches: number[] = []
  for (const offset of offsets) {
    const instant = naive - offset
    const parts = zonedParts(new Date(instant), timeZone)
    const sameWallClock =
      parts.year === year &&
      parts.month === month &&
      parts.day === day &&
      parts.hour === hour &&
      parts.minute === minute &&
      parts.second === 0
    if (sameWallClock && !matches.includes(instant)) matches.push(instant)
  }
  return matches
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone)
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return asUtc - date.getTime()
}
