import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, Pencil, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { PageHeader } from "@/components/layout/PageHeader";
import { IconButton, PrimaryButton, SecondaryButton } from "@/components/ui/Button";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { SearchInput, SegmentedControl, Switch, TextField } from "@/components/ui/Inputs";
import { Modal } from "@/components/ui/Modal";
import { queryKeys, useCategories, useRules } from "@/hooks/useAppData";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import { cn, formatNumber } from "@/utils";
import type { CustomRule, FilterCategory, FilterCategoryId, RuleAction } from "@/types";

const ruleSchema = z.object({
  domain: z.string().trim().min(1, "Enter a domain"),
  action: z.enum(["block", "allow"]),
  category: z.string().min(1, "Choose a category"),
  note: z.string(),
  enabled: z.boolean(),
});

type RuleForm = z.infer<typeof ruleSchema>;

const emptyRule: RuleForm = { domain: "", action: "block", category: "Custom", note: "", enabled: true };

const actionOptions: Array<{ value: RuleAction; label: string }> = [
  { value: "block", label: "Block" },
  { value: "allow", label: "Allow" },
];

export default function RulesPage() {
  const categoriesQuery = useCategories();
  const rulesQuery = useRules();
  const setCategories = useAppStore((state) => state.setCategories);
  const setRules = useAppStore((state) => state.setRules);
  const addToast = useAppStore((state) => state.addToast);
  const requestConfirmation = useAppStore((state) => state.requestConfirmation);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const form = useForm<RuleForm>({
    resolver: zodResolver(ruleSchema),
    defaultValues: emptyRule,
  });
  const { register, handleSubmit, reset, watch, setValue, formState: { errors } } = form;

  const categoryMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: FilterCategoryId; enabled: boolean }) =>
      services.rules.setCategoryEnabled(id, enabled),
    onMutate: ({ id, enabled }) => {
      const current = queryClient.getQueryData<FilterCategory[]>(queryKeys.categories);
      if (!current) return;
      queryClient.setQueryData<FilterCategory[]>(
        queryKeys.categories,
        current.map((category) => (category.id === id ? { ...category, enabled } : category)),
      );
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.categories, data.categories);
      setCategories(data.categories);
      void queryClient.invalidateQueries({ queryKey: queryKeys.categories });
      const name = data.categories.find((category) => category.id === variables.id)?.name ?? "Category";
      addToast({
        title: `${name} ${variables.enabled ? "enabled" : "disabled"}${categoriesQuery.source === "backend" ? "" : " (preview)"}`,
        description: categoriesQuery.source === "backend" ? "Category toggled in Core Service database." : "Only local preview state changed. No filtering was applied.",
        variant: variables.enabled ? "success" : "info",
      });
    },
    onError: () => {
      void categoriesQuery.refetch();
      addToast({ title: "Could not update category", description: "The preview service did not respond.", variant: "error" });
    },
  });

  const ruleMutation = useMutation({
    mutationFn: ({ id, values }: { id: string | null; values: RuleForm }) =>
      id ? services.rules.updateRule(id, values) : services.rules.createRule(values),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.rules, data.rules);
      setRules(data.rules);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rules });
      setModalOpen(false);
      addToast({
        title: variables.id ? "Rule updated" : "Rule added",
        description: rulesQuery.source === "backend" ? "Rule saved to Core Service database." : "Saved to local preview state only. No DNS filtering was changed.",
        variant: "success",
      });
    },
    onError: () => {
      addToast({ title: "Could not save rule", description: "The preview service did not respond.", variant: "error" });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      services.rules.updateRule(id, { enabled }),
    onMutate: ({ id, enabled }) => {
      const current = queryClient.getQueryData<CustomRule[]>(queryKeys.rules);
      if (!current) return;
      queryClient.setQueryData<CustomRule[]>(
        queryKeys.rules,
        current.map((rule) => (rule.id === id ? { ...rule, enabled } : rule)),
      );
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.rules, data.rules);
      setRules(data.rules);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rules });
      addToast({
        title: `Rule ${variables.enabled ? "enabled" : "disabled"}${rulesQuery.source === "backend" ? "" : " (preview)"}`,
        description: rulesQuery.source === "backend" ? "Rule toggled in Core Service database." : "Only local preview state changed. No DNS filtering was applied.",
        variant: variables.enabled ? "success" : "info",
      });
    },
    onError: () => {
      void rulesQuery.refetch();
      addToast({ title: "Could not update rule", description: "The preview service did not respond.", variant: "error" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => services.rules.deleteRule(id),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.rules, data.rules);
      setRules(data.rules);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rules });
      addToast({ title: "Rule deleted", description: rulesQuery.source === "backend" ? "Rule removed from Core Service database." : "Removed from local preview state only.", variant: "info" });
    },
    onError: () => {
      addToast({ title: "Could not delete rule", description: "The preview service did not respond.", variant: "error" });
    },
  });

  if (categoriesQuery.isPending || rulesQuery.isPending) {
    return (
      <>
        <PageHeader title="Rules" breadcrumb="Rules" subtitle="Categories and custom domain rules" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState /></div>
      </>
    );
  }
  if (categoriesQuery.isError || !categoriesQuery.data || rulesQuery.isError || !rulesQuery.data) {
    return (
      <>
        <PageHeader title="Rules" breadcrumb="Rules" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState
            onRetry={() => {
              void categoriesQuery.refetch();
              void rulesQuery.refetch();
            }}
          />
        </div>
      </>
    );
  }

  const categories = categoriesQuery.data;
  const allRules = rulesQuery.data;
  const categoryOptions = Array.from(
    new Set([...categories.map((category) => category.name), ...allRules.map((rule) => rule.category), "Custom"]),
  );
  const term = search.trim().toLowerCase();
  const filtered = allRules.filter(
    (rule) =>
      !term ||
      rule.domain.toLowerCase().includes(term) ||
      rule.category.toLowerCase().includes(term) ||
      rule.note.toLowerCase().includes(term),
  );

  const openCreate = () => {
    setEditingId(null);
    reset(emptyRule);
    setModalOpen(true);
  };

  const openEdit = (rule: CustomRule) => {
    setEditingId(rule.id);
    reset({ domain: rule.domain, action: rule.action, category: rule.category, note: rule.note, enabled: rule.enabled });
    setModalOpen(true);
  };

  const requestDelete = (rule: CustomRule) => {
    requestConfirmation({
      title: "Delete custom rule?",
      message: `“${rule.domain}” will be removed from preview state. No filtering behavior changes in this build.`,
      confirmLabel: "Delete rule",
      tone: "danger",
      onConfirm: () => deleteMutation.mutate(rule.id),
    });
  };

  const columns: DataColumn<CustomRule>[] = [
    {
      key: "domain",
      header: "Domain",
      render: (row) => <span className="text-mono text-[11px] font-medium text-[var(--text-primary)]">{row.domain}</span>,
    },
    {
      key: "action",
      header: "Action",
      width: "88px",
      render: (row) => (
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
            row.action === "block"
              ? "bg-[rgba(var(--status-critical-rgb),0.12)] text-[var(--status-critical)]"
              : "bg-[rgba(var(--status-protected-rgb),0.12)] text-[var(--status-protected)]",
          )}
        >
          {row.action === "block" ? "Block" : "Allow"}
        </span>
      ),
    },
    {
      key: "category",
      header: "Category",
      width: "150px",
      render: (row) => <span className="text-[11px] text-[var(--text-secondary)]">{row.category}</span>,
    },
    {
      key: "note",
      header: "Note",
      render: (row) => <span className="text-[11px] text-[var(--text-tertiary)]">{row.note || "—"}</span>,
    },
    {
      key: "enabled",
      header: "Enabled",
      width: "88px",
      align: "right",
      render: (row) => (
        <span className="inline-flex justify-end">
          <Switch
            checked={row.enabled}
            onChange={(next) => toggleMutation.mutate({ id: row.id, enabled: next })}
            disabled={toggleMutation.isPending}
            label={`Toggle rule ${row.domain}`}
          />
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      width: "76px",
      align: "right",
      render: (row) => (
        <span className="inline-flex justify-end gap-0.5">
          <IconButton label={`Edit ${row.domain}`} size="sm" onClick={() => openEdit(row)}>
            <Pencil className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton label={`Delete ${row.domain}`} size="sm" onClick={() => requestDelete(row)}>
            <Trash2 className="h-3.5 w-3.5" />
          </IconButton>
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Rules"
        breadcrumb="Rules"
        subtitle="Categories and custom domain rules"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            {categoriesQuery.source === "backend" ? "Backend data" : "Demo / preview"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          <GlassCard>
            <CardHeader title="Filter categories" subtitle="Preview categories — toggles change local state only" />
            <div className="grid grid-cols-2 gap-3">
              {categories.map((category) => (
                <div key={category.id} className="rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]",
                          category.enabled
                            ? "bg-[var(--accent-tint)] text-[var(--flame-orange)]"
                            : "bg-[var(--glass-bg)] text-[var(--text-tertiary)]",
                        )}
                      >
                        {category.id === "malware" || category.id === "phishing" ? (
                          <ShieldCheck className="h-4 w-4" />
                        ) : (
                          <Ban className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-[var(--text-primary)]">{category.name}</p>
                        <p className="mt-0.5 text-[10px] leading-snug text-[var(--text-secondary)]">{category.description}</p>
                      </div>
                    </div>
                    <Switch
                      checked={category.enabled}
                      onChange={(next) => categoryMutation.mutate({ id: category.id, enabled: next })}
                      disabled={categoryMutation.isPending}
                      label={`Toggle ${category.name} category`}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--border-color)] pt-2.5 text-[10px] text-[var(--text-tertiary)]">
                    <span>{formatNumber(category.ruleCount)} rules</span>
                    <span>Updated {category.lastUpdated}</span>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard>
            <CardHeader
              title="Custom rules"
              subtitle="Domain-level preview entries stored locally"
              action={
                <PrimaryButton onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" /> Add rule
                </PrimaryButton>
              }
            />
            <SearchInput value={search} onChange={setSearch} placeholder="Search domain, category or note" className="mb-3 max-w-[320px]" />
            {filtered.length === 0 ? (
              <EmptyState
                title={term ? "No rules match" : "No custom rules yet"}
                message={term ? "Adjust your search to see more rules." : "Add a domain rule to see it here in preview state."}
                icon={<Search className="h-5 w-5" />}
                action={
                  <SecondaryButton onClick={openCreate}>
                    <Plus className="h-3.5 w-3.5" /> Add rule
                  </SecondaryButton>
                }
              />
            ) : (
              <DataTable columns={columns} data={filtered} rowKey={(row) => row.id} compact />
            )}
          </GlassCard>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {categoriesQuery.source === "backend"
              ? "Backend data — categories and rules from Core Service database. DNS filtering applies when protection is enabled."
              : "INFERNO preview — categories and rules are simulated local data. No DNS filtering is active."}
          </p>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit custom rule" : "New custom rule"}
        description="Saved to local preview state only — no DNS filtering is changed."
        footer={
          <>
            <SecondaryButton type="button" onClick={() => setModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton
              type="submit"
              form="rule-form"
              loading={ruleMutation.isPending}
            >
              {editingId ? "Save changes" : "Add rule"}
            </PrimaryButton>
          </>
        }
      >
        <form
          id="rule-form"
          className="space-y-[var(--section-gap)]"
          onSubmit={handleSubmit((values) => ruleMutation.mutate({ id: editingId, values }))}
        >
          <TextField label="Domain" placeholder="example.com or *.example.com" {...register("domain")} error={errors.domain?.message} />
          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Action</span>
            <SegmentedControl
              value={watch("action")}
              options={actionOptions}
              label="Rule action"
              onChange={(value) => setValue("action", value, { shouldDirty: true })}
            />
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Category</span>
            <select
              {...register("category")}
              className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border-color)] bg-[var(--glass-bg)] px-3 text-[12px] text-[var(--text-primary)] outline-none focus:border-[rgba(var(--inferno-red-rgb),0.5)]"
            >
              {categoryOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
            {errors.category?.message && (
              <span className="mt-1 block text-[10px] text-[var(--status-critical)]">{errors.category.message}</span>
            )}
          </label>
          <TextField label="Note (optional)" placeholder="Why this rule exists" {...register("note")} />
          <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
            <div>
              <p className="text-[12px] font-medium text-[var(--text-primary)]">Enabled</p>
              <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">Disabled rules stay saved but are not applied.</p>
            </div>
            <Switch
              checked={watch("enabled")}
              onChange={(next) => setValue("enabled", next, { shouldDirty: true })}
              label="Rule enabled"
            />
          </div>
        </form>
      </Modal>
    </>
  );
}
