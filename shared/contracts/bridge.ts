/**
 * Planned contract for the authenticated local bridge between the Tauri host and
 * the future Go INFERNO Core Service. This file is documentation of the seam —
 * the preview frontend does not import or send these messages.
 */

export type BridgeCommand =
  | "dashboard.get"
  | "protection.get"
  | "protection.setEnabled"
  | "protection.setMode"
  | "devices.list"
  | "activity.query"
  | "rules.listCategories"
  | "rules.listRules"
  | "rules.createRule"
  | "rules.updateRule"
  | "rules.deleteRule"
  | "schedules.list"
  | "schedules.create"
  | "schedules.update"
  | "schedules.delete"
  | "security.get"
  | "security.update"
  | "updates.get"
  | "updates.check"
  | "updates.applyBlocklist"
  | "diagnostics.get"
  | "settings.get"
  | "settings.update";

export interface BridgeRequest<T = unknown> {
  id: string;
  command: BridgeCommand;
  payload?: T;
}

export interface BridgeResponse<T> {
  id: string;
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

export interface BridgeHealth {
  connected: boolean;
  transport: "windows-named-pipes";
  serviceVersion: string | null;
}
