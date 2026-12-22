import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { PageHeader } from "@/components/layout/PageHeader";
import { IconButton, PrimaryButton, SecondaryButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { Switch, TextField } from "@/components/ui/Inputs";
import { Modal } from "@/components/ui/Modal";
import { queryKeys, useCategories, useDevices, useSchedules } from "@/hooks/useAppData";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import { cn } from "@/utils";
import type { Schedule } from "@/types";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const scheduleSchema = z.object({
  name: z.string().trim().min(1, "Enter a schedule name"),
  days: z.array(z.number().int().min(0).max(6)).min(1, "Select at least one day"),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Choose a start time"),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Choose an end time"),
  categories: z.array(z.string()),
  devices: z.array(z.string()),
  enabled: z.boolean(),
});

type ScheduleForm = z.infer<typeof scheduleSchema>;

const emptySchedule: ScheduleForm = {
  name: "",
  days: [],
  startTime: "19:00",
  endTime: "07:00",
  categories: [],
  devices: [],
  enabled: true,
};

export default function SchedulesPage() {
  const schedulesQuery = useSchedules();
  const categoriesQuery = useCategories();
  const devicesQuery = useDevices();
  const setSchedules = useAppStore((state) => state.setSchedules);
  const addToast = useAppStore((state) => state.addToast);
  const requestConfirmation = useAppStore((state) => state.requestConfirmation);
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const form = useForm<ScheduleForm>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: emptySchedule,
  });
  const { register, handleSubmit, reset, watch, setValue, getValues, formState: { errors } } = form;

  const saveMutation = useMutation({
    mutationFn: ({ id, values }: { id: string | null; values: ScheduleForm }) =>
      id ? services.schedules.update(id, values) : services.schedules.create(values),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.schedules, data.schedules);
      setSchedules(data.schedules);
      void queryClient.invalidateQueries({ queryKey: queryKeys.schedules });
      setModalOpen(false);
      addToast({
        title: variables.id ? "Schedule updated" : "Schedule created",
        description: schedulesQuery.source === "backend" ? "Schedule saved to Core Service database." : "Stored in local preview state only. No device or network settings were changed.",
        variant: "success",
      });
    },
    onError: () => {
      addToast({ title: "Could not save schedule", description: "The preview service did not respond.", variant: "error" });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      services.schedules.setEnabled(id, enabled),
    onMutate: ({ id, enabled }) => {
      const current = queryClient.getQueryData<Schedule[]>(queryKeys.schedules);
      if (!current) return;
      queryClient.setQueryData<Schedule[]>(
        queryKeys.schedules,
        current.map((schedule) => (schedule.id === id ? { ...schedule, enabled } : schedule)),
      );
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.schedules, data.schedules);
      setSchedules(data.schedules);
      void queryClient.invalidateQueries({ queryKey: queryKeys.schedules });
      addToast({
        title: `Schedule ${variables.enabled ? "enabled" : "paused"}${schedulesQuery.source === "backend" ? "" : " (preview)"}`,
        description: schedulesQuery.source === "backend" ? "Schedule toggled in Core Service database." : "Only local preview state changed. Nothing was applied to your network.",
        variant: variables.enabled ? "success" : "info",
      });
    },
    onError: () => {
      void schedulesQuery.refetch();
      addToast({ title: "Could not update schedule", description: "The preview service did not respond.", variant: "error" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => services.schedules.delete(id),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.schedules, data.schedules);
      setSchedules(data.schedules);
      void queryClient.invalidateQueries({ queryKey: queryKeys.schedules });
      addToast({ title: "Schedule deleted", description: schedulesQuery.source === "backend" ? "Schedule removed from Core Service database." : "Removed from local preview state only.", variant: "info" });
    },
    onError: () => {
      addToast({ title: "Could not delete schedule", description: "The preview service did not respond.", variant: "error" });
    },
  });

  if (schedulesQuery.isPending) {
    return (
      <>
        <PageHeader title="Schedules" breadcrumb="Schedules" subtitle="Time-based preview rules" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState /></div>
      </>
    );
  }
  if (schedulesQuery.isError || !schedulesQuery.data) {
    return (
      <>
        <PageHeader title="Schedules" breadcrumb="Schedules" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState onRetry={() => void schedulesQuery.refetch()} />
        </div>
      </>
    );
  }

  const schedules = schedulesQuery.data;
  const categoryOptions = categoriesQuery.data?.map((category) => category.name) ?? [];
  const deviceOptions = devicesQuery.data?.map((device) => device.name) ?? [];

  const openCreate = () => {
    setEditingId(null);
    reset(emptySchedule);
    setModalOpen(true);
  };

  const openEdit = (schedule: Schedule) => {
    setEditingId(schedule.id);
    reset({
      name: schedule.name,
      days: schedule.days,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      categories: schedule.categories,
      devices: schedule.devices,
      enabled: schedule.enabled,
    });
    setModalOpen(true);
  };

  const requestDelete = (schedule: Schedule) => {
    requestConfirmation({
      title: "Delete schedule?",
      message: `“${schedule.name}” will be removed from preview state. No device or network settings are changed.`,
      confirmLabel: "Delete schedule",
      tone: "danger",
      onConfirm: () => deleteMutation.mutate(schedule.id),
    });
  };

  const toggleDay = (day: number) => {
    const current = getValues("days");
    setValue("days", current.includes(day) ? current.filter((item) => item !== day) : [...current, day], { shouldDirty: true });
  };

  const toggleCategory = (option: string) => {
    const current = getValues("categories");
    setValue("categories", current.includes(option) ? current.filter((item) => item !== option) : [...current, option], { shouldDirty: true });
  };

  const toggleDevice = (option: string) => {
    const current = getValues("devices");
    setValue("devices", current.includes(option) ? current.filter((item) => item !== option) : [...current, option], { shouldDirty: true });
  };

  const renderChips = (items: string[], emptyLabel: string) =>
    items.length === 0 ? (
      <span className="text-[10px] text-[var(--text-tertiary)]">{emptyLabel}</span>
    ) : (
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <span key={item} className="rounded-full bg-[var(--hover-surface)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
            {item}
          </span>
        ))}
      </div>
    );

  return (
    <>
      <PageHeader
        title="Schedules"
        breadcrumb="Schedules"
        subtitle="Time-based rules across your network"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            {schedulesQuery.source === "backend" ? "Backend data" : "Demo / preview"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          <GlassCard>
            <CardHeader
              title="Weekly overview"
              subtitle={schedulesQuery.source === "backend" ? "Coverage from enabled schedules" : "Coverage from enabled preview schedules"}
              action={<CalendarDays className="h-4 w-4 text-[var(--text-tertiary)]" />}
            />
            <div className="grid grid-cols-7 gap-2">
              {DAY_LABELS.map((label, index) => {
                const active = schedules.filter((schedule) => schedule.enabled && schedule.days.includes(index));
                return (
                  <div
                    key={label}
                    className={cn(
                      "rounded-[12px] border p-2.5 text-center transition-colors",
                      active.length > 0
                        ? "border-[rgba(var(--flame-orange-rgb),0.28)] bg-[rgba(var(--flame-orange-rgb),0.08)]"
                        : "border-[var(--border-color)] bg-[var(--hover-surface)]",
                    )}
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">{label}</p>
                    <p className={cn("mt-1.5 text-[15px] font-semibold", active.length > 0 ? "text-[var(--flame-orange)]" : "text-[var(--text-tertiary)]")}>
                      {active.length}
                    </p>
                    <p className="mt-0.5 text-[9px] text-[var(--text-tertiary)]">schedule{active.length === 1 ? "" : "s"}</p>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[10px] text-[var(--text-tertiary)]">
              {schedulesQuery.source === "backend"
                ? "Counts reflect enabled schedules from Core Service. Applied when protection is enabled."
                : "Counts reflect enabled preview schedules only. Nothing here is applied to your network."}
            </p>
          </GlassCard>

          <GlassCard>
            <CardHeader
              title="Schedules"
              subtitle={schedulesQuery.source === "backend" ? "Schedules from Core Service database" : "Preview entries stored locally"}
              action={
                <PrimaryButton onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" /> New schedule
                </PrimaryButton>
              }
            />
            {schedules.length === 0 ? (
              <EmptyState
                title="No schedules yet"
                message={schedulesQuery.source === "backend" ? "Create a schedule to apply time-based rules when protection is enabled." : "Create a schedule to preview time-based rules. Nothing will be applied to your network."}
                icon={<CalendarDays className="h-5 w-5" />}
                action={
                  <SecondaryButton onClick={openCreate}>
                    <Plus className="h-3.5 w-3.5" /> New schedule
                  </SecondaryButton>
                }
              />
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {schedules.map((schedule) => (
                  <div key={schedule.id} className="rounded-[14px] border border-[var(--border-color)] bg-[var(--hover-surface)]">
                    <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] p-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">{schedule.name}</h3>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[9px] font-semibold",
                              schedule.enabled
                                ? "bg-[rgba(var(--status-protected-rgb),0.12)] text-[var(--status-protected)]"
                                : "bg-[var(--glass-bg)] text-[var(--text-tertiary)]",
                            )}
                          >
                            {schedule.enabled ? "Enabled" : "Paused"}
                          </span>
                        </div>
                        <p className="mt-1 text-mono text-[11px] text-[var(--text-secondary)]">
                          {schedule.startTime} – {schedule.endTime}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <IconButton label={`Edit ${schedule.name}`} size="sm" onClick={() => openEdit(schedule)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton label={`Delete ${schedule.name}`} size="sm" onClick={() => requestDelete(schedule)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    </div>
                    <div className="space-y-3 p-4">
                      <div>
                        <p className="mb-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">Days</p>
                        <div className="flex flex-wrap gap-1">
                          {DAY_LABELS.map((label, index) => (
                            <span
                              key={label}
                              className={cn(
                                "rounded-[6px] px-1.5 py-0.5 text-[9px] font-medium",
                                schedule.days.includes(index)
                                  ? "bg-[var(--accent-tint)] text-[var(--flame-orange)]"
                                  : "bg-[var(--glass-bg)] text-[var(--text-tertiary)]",
                              )}
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="mb-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">Enabled categories</p>
                        {renderChips(schedule.categories, "All categories")}
                      </div>
                      <div>
                        <p className="mb-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">Assigned devices</p>
                        {renderChips(schedule.devices, "All devices")}
                      </div>
                      <div className="flex items-center justify-between gap-3 border-t border-[var(--border-color)] pt-3">
                        <span className="text-[10px] text-[var(--text-tertiary)]">
                          {schedule.enabled ? "Active in preview only" : "Paused in preview"}
                        </span>
                        <Switch
                          checked={schedule.enabled}
                          onChange={(next) => toggleMutation.mutate({ id: schedule.id, enabled: next })}
                          disabled={toggleMutation.isPending}
                          label={`Toggle ${schedule.name}`}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {schedulesQuery.source === "backend"
              ? "Backend data — schedules from Core Service database. Applied when protection is enabled."
              : "INFERNO preview — schedules are simulated local data. No devices are contacted and no rules are enforced."}
          </p>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit schedule" : "New schedule"}
        description={schedulesQuery.source === "backend" ? "Saved to Core Service database — applied when protection is enabled." : "Saved to local preview state only — no network rules are applied."}
        width={520}
        footer={
          <>
            <SecondaryButton type="button" onClick={() => setModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" form="schedule-form" loading={saveMutation.isPending}>
              {editingId ? "Save changes" : "Create schedule"}
            </PrimaryButton>
          </>
        }
      >
        <form
          id="schedule-form"
          className="space-y-[var(--section-gap)]"
          onSubmit={handleSubmit((values) => saveMutation.mutate({ id: editingId, values }))}
        >
          <TextField label="Name" placeholder="Evening Family Mode" {...register("name")} error={errors.name?.message} />
          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Days</span>
            <div className="grid grid-cols-7 gap-1.5">
              {DAY_LABELS.map((label, index) => {
                const selected = watch("days").includes(index);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleDay(index)}
                    className={cn(
                      "h-9 rounded-[9px] border text-[11px] font-medium transition-colors",
                      selected
                        ? "border-transparent bg-gradient-to-r from-[#F04444] to-[#FF6B35] text-white"
                        : "border-[var(--border-color)] bg-[var(--glass-bg)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {errors.days?.message && (
              <span className="mt-1 block text-[10px] text-[var(--status-critical)]">{errors.days.message}</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Start time" type="time" {...register("startTime")} error={errors.startTime?.message} />
            <TextField label="End time" type="time" {...register("endTime")} error={errors.endTime?.message} />
          </div>
          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Categories</span>
            <div className="grid grid-cols-2 gap-1.5">
              {categoryOptions.map((option) => {
                const selected = watch("categories").includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleCategory(option)}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-[9px] border px-2.5 py-1.5 text-left text-[11px] transition-colors",
                      selected
                        ? "border-[rgba(var(--inferno-red-rgb),0.4)] bg-[var(--accent-tint)] text-[var(--text-primary)]"
                        : "border-[var(--border-color)] bg-[var(--glass-bg)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]",
                    )}
                  >
                    <span className="truncate">{option}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--flame-orange)]" />}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Devices</span>
            <div className="grid grid-cols-2 gap-1.5">
              {deviceOptions.map((option) => {
                const selected = watch("devices").includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleDevice(option)}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-[9px] border px-2.5 py-1.5 text-left text-[11px] transition-colors",
                      selected
                        ? "border-[rgba(var(--inferno-red-rgb),0.4)] bg-[var(--accent-tint)] text-[var(--text-primary)]"
                        : "border-[var(--border-color)] bg-[var(--glass-bg)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]",
                    )}
                  >
                    <span className="truncate">{option}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--flame-orange)]" />}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
            <div>
              <p className="text-[12px] font-medium text-[var(--text-primary)]">Enabled</p>
              <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">Disabled schedules stay saved but are not active in preview.</p>
            </div>
            <Switch
              checked={watch("enabled")}
              onChange={(next) => setValue("enabled", next, { shouldDirty: true })}
              label="Schedule enabled"
            />
          </div>
        </form>
      </Modal>
    </>
  );
}
