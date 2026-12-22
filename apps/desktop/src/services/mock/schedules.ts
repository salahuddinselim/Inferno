import type { ScheduleService } from "@/services/interfaces";
import type { Schedule, ScheduleDraft, SchedulesResponse } from "@/types";
import { delay, loadPreview, savePreview, uid } from "./storage";

function materialize(draft: ScheduleDraft, id: string): Schedule {
  return { ...draft, id };
}

export const mockScheduleService: ScheduleService = {
  list: () => delay({ schedules: loadPreview().schedules, source: "preview" }, 240),

  async create(draft: ScheduleDraft): Promise<SchedulesResponse> {
    const schedules = [materialize(draft, uid("sched")), ...loadPreview().schedules];
    savePreview({ schedules });
    return delay({ schedules, source: "preview" }, 200);
  },

  async update(id: string, draft: ScheduleDraft): Promise<SchedulesResponse> {
    const schedules = loadPreview().schedules.map((schedule) =>
      schedule.id === id ? materialize(draft, id) : schedule,
    );
    savePreview({ schedules });
    return delay({ schedules, source: "preview" }, 200);
  },

  async delete(id: string): Promise<SchedulesResponse> {
    const schedules = loadPreview().schedules.filter((schedule) => schedule.id !== id);
    savePreview({ schedules });
    return delay({ schedules, source: "preview" }, 200);
  },

  async setEnabled(id: string, enabled: boolean): Promise<SchedulesResponse> {
    const schedules = loadPreview().schedules.map((schedule) =>
      schedule.id === id ? { ...schedule, enabled } : schedule,
    );
    savePreview({ schedules });
    return delay({ schedules, source: "preview" }, 140);
  },
};
