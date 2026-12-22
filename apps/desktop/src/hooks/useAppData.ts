import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import type {
  ActivityQuery,
  ActivityRecord,
  AppSettings,
  DashboardData,
  DevicesResponse,
  CategoriesResponse,
  RulesResponse,
  Paginated,
  ProtectionData,
  SchedulesResponse,
  SecurityConfigResponse,
  UpdatesResponse,
  DiagnosticsData,
} from "@/types";

export const queryKeys = {
  dashboard: ["dashboard"] as const,
  protection: ["protection"] as const,
  devices: ["devices"] as const,
  activity: (query: ActivityQuery) => ["activity", query] as const,
  categories: ["categories"] as const,
  rules: ["rules"] as const,
  schedules: ["schedules"] as const,
  security: ["security"] as const,
  updates: ["updates"] as const,
  diagnostics: ["diagnostics"] as const,
  settings: ["settings"] as const,
};

export function useSettings() {
  const setSettings = useAppStore((state) => state.setSettings);
  const query = useQuery<AppSettings>({
    queryKey: queryKeys.settings,
    queryFn: services.settings.get,
    staleTime: 30_000,
    retry: 1,
  });
  useEffect(() => {
    if (query.data) setSettings(query.data);
  }, [query.data, setSettings]);
  return query;
}

export function useDashboard() {
  return useQuery<DashboardData>({
    queryKey: queryKeys.dashboard,
    queryFn: services.dashboard.getDashboard,
    staleTime: 30_000,
  });
}

export function useProtection() {
  const setProtection = useAppStore((state) => state.setProtection);
  const query = useQuery<ProtectionData>({
    queryKey: queryKeys.protection,
    queryFn: services.protection.getState,
    staleTime: 15_000,
  });
  useEffect(() => {
    if (query.data) setProtection(query.data);
  }, [query.data, setProtection]);
  return query;
}

export function useDevices() {
  const setDevices = useAppStore((state) => state.setDevices);
  const query = useQuery<DevicesResponse>({
    queryKey: queryKeys.devices,
    queryFn: services.devices.list,
    staleTime: 30_000,
  });
  useEffect(() => {
    if (query.data) setDevices(query.data.devices);
  }, [query.data, setDevices]);
  return {
    data: query.data?.devices,
    source: query.data?.source,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    failureCount: query.failureCount,
    failureReason: query.failureReason,
  };
}

export function useActivity(query: ActivityQuery) {
  return useQuery<Paginated<ActivityRecord>>({
    queryKey: queryKeys.activity(query),
    queryFn: () => services.activity.query(query),
    staleTime: 10_000,
    placeholderData: (previous) => previous,
  });
}

export function useCategories() {
  const setCategories = useAppStore((state) => state.setCategories);
  const query = useQuery<CategoriesResponse>({
    queryKey: queryKeys.categories,
    queryFn: services.rules.listCategories,
    staleTime: 30_000,
  });
  useEffect(() => {
    if (query.data) setCategories(query.data.categories);
  }, [query.data, setCategories]);
  return {
    data: query.data?.categories,
    source: query.data?.source,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    failureCount: query.failureCount,
    failureReason: query.failureReason,
  };
}

export function useRules() {
  const setRules = useAppStore((state) => state.setRules);
  const query = useQuery<RulesResponse>({
    queryKey: queryKeys.rules,
    queryFn: services.rules.listRules,
    staleTime: 30_000,
  });
  useEffect(() => {
    if (query.data) setRules(query.data.rules);
  }, [query.data, setRules]);
  return {
    data: query.data?.rules,
    source: query.data?.source,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    failureCount: query.failureCount,
    failureReason: query.failureReason,
  };
}

export function useSchedules() {
  const setSchedules = useAppStore((state) => state.setSchedules);
  const query = useQuery<SchedulesResponse>({
    queryKey: queryKeys.schedules,
    queryFn: services.schedules.list,
    staleTime: 30_000,
  });
  useEffect(() => {
    if (query.data) setSchedules(query.data.schedules);
  }, [query.data, setSchedules]);
  return {
    data: query.data?.schedules,
    source: query.data?.source,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    failureCount: query.failureCount,
    failureReason: query.failureReason,
  };
}

export function useSecurity() {
  const setSecurity = useAppStore((state) => state.setSecurity);
  const query = useQuery<SecurityConfigResponse>({
    queryKey: queryKeys.security,
    queryFn: services.security.get,
    staleTime: 30_000,
  });
  useEffect(() => {
    if (query.data) setSecurity(query.data);
  }, [query.data, setSecurity]);
  return {
    data: query.data,
    source: query.data?.source,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    failureCount: query.failureCount,
    failureReason: query.failureReason,
  };
}

export function useUpdates() {
  const setUpdates = useAppStore((state) => state.setUpdates);
  const query = useQuery<UpdatesResponse>({
    queryKey: queryKeys.updates,
    queryFn: services.updates.get,
    staleTime: 15_000,
  });
  useEffect(() => {
    if (query.data) setUpdates(query.data);
  }, [query.data, setUpdates]);
  return {
    data: query.data,
    source: query.data?.source,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    failureCount: query.failureCount,
    failureReason: query.failureReason,
  };
}

export function useDiagnostics() {
  const setDiagnostics = useAppStore((state) => state.setDiagnostics);
  const query = useQuery<DiagnosticsData>({
    queryKey: queryKeys.diagnostics,
    queryFn: services.diagnostics.get,
    staleTime: 0,
  });
  useEffect(() => {
    if (query.data) setDiagnostics(query.data);
  }, [query.data, setDiagnostics]);
  return query;
}