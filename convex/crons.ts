import { cronJobs } from "convex/server"
import { internal } from "./_generated/api"
import { SCHEDULED_PUBLICATION_LIMITS } from "../lib/domain/scheduled-publication"

const crons = cronJobs()

crons.interval(
  "publish-due-scheduled-posts",
  { minutes: SCHEDULED_PUBLICATION_LIMITS.intervalMinutes },
  internal.posts.publishDueScheduledPosts,
  {}
)

// Sesiones terminales de Composer con más de 90 días. No toca los posts.
crons.daily(
  "purge-expired-composer-sessions",
  { hourUTC: 4, minuteUTC: 0 },
  internal.composer.purgeExpiredSessions,
  { limit: 50 }
)

export default crons
