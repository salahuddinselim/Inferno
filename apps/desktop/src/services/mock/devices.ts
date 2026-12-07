import type { DeviceService } from "@/services/interfaces";
import { delay, loadPreview } from "./storage";

export const mockDeviceService: DeviceService = {
  list: () => delay(loadPreview().devices, 300),
  getById: (id) => delay(loadPreview().devices.find((device) => device.id === id) ?? null, 160),
};
