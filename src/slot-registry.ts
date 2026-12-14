export interface SlotEntry {
  id: string;
  container: HTMLElement;
  priority: number;
  order: number;
}

/**
 * Pure priority resolver for active video slots.
 *
 * Resolution order:
 * 1. Explicitly pinned slot (if currently mounted)
 * 2. Highest `priority` mounted slot
 * 3. Most recently mounted slot on equal priority
 */
export function resolveActiveSlot(
  slots: ReadonlyMap<string, SlotEntry>,
  pinnedSlotId: string | null,
): SlotEntry | null {
  if (pinnedSlotId) {
    const pinned = slots.get(pinnedSlotId);
    if (pinned) return pinned;
  }

  let best: SlotEntry | null = null;
  for (const entry of slots.values()) {
    if (
      !best ||
      entry.priority > best.priority ||
      (entry.priority === best.priority && entry.order > best.order)
    ) {
      best = entry;
    }
  }
  return best;
}
