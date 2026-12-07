import type { ScheduleService } from "@/services/interfaces";
import type { Schedule, ScheduleDraft } from "@/types";
import { delay, loadPreview, savePreview, uid } from "./storage";

function materialize(draft: ScheduleDraft, id: string): Schedule {
  return { ...draft, id };
}

export const mockScheduleService: ScheduleService = {
  list: () => delay(loadPreview().schedules, 240),

  async create(draft: ScheduleDraft) {
    const schedules = [materialize(draft, uid("sched")), ...loadPreview().schedules];
    savePreview({ schedules });
    return delay(schedules, 200);
  },

  async update(id: string, draft: ScheduleDraft) {
    const schedules = loadPreview().schedules.map((schedule) =>
      schedule.id === id ? materialize(draft, id) : schedule,
    );
    savePreview({ schedules });
    return delay(schedules, 200);
  },

  async delete(id: string) {
    const schedules = loadPreview().schedules.filter((schedule) => schedule.id !== id);
    savePreview({ schedules });
    return delay(schedules, 200);
  },

  async setEnabled(id: string, enabled: boolean) {
    const schedules = loadPreview().schedules.map((schedule) =>
      schedule.id === id ? { ...schedule, enabled } : schedule,
    );
    savePreview({ schedules });
    return delay(schedules, 140);
  },
};
