"use client"

import { Eye, Save, Send, Star, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { PostStatus } from "@/lib/domain/entities"

function labelForStatus(status: PostStatus): string {
  switch (status) {
    case "published":
      return "Publicar"
    case "scheduled":
      return "Programar"
    case "draft":
      return "Guardar borrador"
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

function iconForStatus(status: PostStatus) {
  switch (status) {
    case "published":
      return Send
    case "scheduled":
      return Clock
    case "draft":
      return Save
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export interface EditorActionBarProps {
  mode: "create" | "edit"
  publishedSlug?: string | null
  postId?: string
  status: PostStatus
  onStatusChange: (status: PostStatus) => void
  isSaving: boolean
  onSave: () => void
  canSchedule?: boolean
  isFeatured?: boolean
  onToggleFeatured?: () => void
}

export function EditorActionBar({
  mode,
  publishedSlug,
  postId,
  status,
  onStatusChange,
  isSaving,
  onSave,
  canSchedule = false,
  isFeatured,
  onToggleFeatured,
}: EditorActionBarProps) {
  const saveLabel = labelForStatus(status)
  const SaveIcon = iconForStatus(status)
  const scheduleBlocked = status === "scheduled" && !canSchedule
  return (
    <div className="flex flex-wrap items-center gap-2">

      {/* Featured Star Toggle */}
      {onToggleFeatured && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggleFeatured}
          title={isFeatured ? "Post destacado" : "Marcar como destacado"}
          className={`cursor-pointer ${isFeatured ? "text-amber-500 hover:text-amber-600" : "text-muted-foreground"}`}
        >
          <Star className={`size-4 ${isFeatured ? "fill-amber-400 text-amber-500" : ""}`} />
        </Button>
      )}

      {/* Status Selector */}
      <select
        value={status}
        onChange={(e) => onStatusChange(e.target.value as PostStatus)}
        className="h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer font-medium"
      >
        <option value="draft">Borrador</option>
        <option value="published">Publicado</option>
        <option value="scheduled">Programado</option>
      </select>

      {/* View Live Article */}
      {status === "published" && publishedSlug && (
        <Button
          variant="ghost"
          size="sm"
          render={<a href={`/post/${publishedSlug}`} target="_blank" rel="noreferrer" />}
        >
          <Eye data-icon="inline-start" />
          <span className="hidden sm:inline">Ver en blog</span>
        </Button>
      )}

      {/* Save Button */}
      <Button
        size="sm"
        onClick={onSave}
        disabled={isSaving || scheduleBlocked}
        title={scheduleBlocked ? "Indica fecha, hora y zona horaria para programar" : undefined}
        className="cursor-pointer"
      >
        {isSaving ? <Spinner className="size-3.5" /> : <SaveIcon data-icon="inline-start" />}
        {saveLabel}
      </Button>
    </div>
  )
}
