// src/offline/syncService.ts

import { dbPromise } from "./queueDB"
import { supabase } from "@/lib/supabase"

let isSyncing = false

export async function syncQueue() {
  if (isSyncing || !navigator.onLine) return
  isSyncing = true

  try {
    const db = await dbPromise
    // Never hold an IndexedDB transaction open while awaiting network requests.
    const items = await db.getAll("queue")

    for (const item of items) {
      try {
        const payload = item.payload

        if (item.action === "CREATE_BACKLOG") {
          const { error } = await supabase.rpc("create_backlog_with_notification", {
            p_backlog: payload.backlog,
            p_spareparts: payload.spareparts || [],
            p_tools: payload.tools || [],
            p_manpower: payload.manpower || [],
            p_submission_id: payload.submissionId,
          })
          if (error) throw error
        } else if (item.action === "INSERT") {
          // Block legacy offline backlog child rows that were queued without a
          // parent ID. Do not silently create orphan rows during queue replay.
          if (["backlog_spareparts", "backlog_tools", "backlog_manpower"].includes(payload.table) && !payload.data?.backlog_id) {
            throw new Error("Legacy offline Backlog child row has no backlog_id; resolve this queue item before continuing sync.")
          }
          const { error } = await supabase.from(payload.table).insert(payload.data)
          if (error) throw error
        } else if (item.action === "UPDATE") {
          const { error } = await supabase
            .from(payload.table)
            .update(payload.data)
            .match(payload.match)
          if (error) throw error
        } else if (item.action === "DELETE") {
          const { error } = await supabase
            .from(payload.table)
            .delete()
            .match(payload.match)
          if (error) throw error
        } else {
          throw new Error(`Aksi offline tidak dikenal: ${item.action}`)
        }

        // Remove only after Supabase confirms success. Atomic Backlog RPC is
        // idempotent, so a lost response can safely be replayed.
        await db.delete("queue", item.id)
      } catch (err) {
        console.error("Sync gagal; queue item dipertahankan:", item, err)
        // Keep queue order deterministic. Later items may depend on this one.
        break
      }
    }
  } catch (err) {
    console.error("Gagal membaca offline queue:", err)
  } finally {
    isSyncing = false
  }
}
