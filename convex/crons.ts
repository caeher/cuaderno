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

export default crons
