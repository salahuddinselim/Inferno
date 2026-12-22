import type { ActivityService } from "@/services/interfaces";
import type { ActivityQuery, ActivityRecord, Paginated } from "@/types";
import { activityRecords } from "./data";
import { delay } from "./storage";

function matchesDate(timestamp: string, date: ActivityQuery["date"]): boolean {
  if (date === "all") return true;
  const then = new Date(timestamp).getTime();
  const now = Date.now();
  if (date === "today") return now - then < 86_400_000;
  return now - then < 7 * 86_400_000;
}

export const mockActivityService: ActivityService = {
  query(query: ActivityQuery): Promise<Paginated<ActivityRecord>> {
    const term = query.search.trim().toLowerCase();
    const filtered = activityRecords.filter((record) => {
      if (term && !record.domain.toLowerCase().includes(term) && !record.device.toLowerCase().includes(term)) return false;
      if (query.category !== "all" && record.category !== query.category) return false;
      if (query.device !== "all" && record.device !== query.device) return false;
      if (query.decision !== "all" && record.decision !== query.decision) return false;
      return matchesDate(record.timestamp, query.date);
    });
    const start = (query.page - 1) * query.pageSize;
    return delay(
      {
        items: filtered.slice(start, start + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
        source: "preview",
      },
      240,
    );
  },
};
