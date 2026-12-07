import type { DashboardService } from "@/services/interfaces";
import { makeDashboard } from "./data";
import { delay } from "./storage";

export const mockDashboardService: DashboardService = {
  getDashboard: () => delay(makeDashboard(), 360),
};
