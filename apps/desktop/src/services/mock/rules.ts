import type { RulesService } from "@/services/interfaces";
import type { CustomRule, FilterCategoryId } from "@/types";
import { delay, loadPreview, savePreview, uid } from "./storage";

export const mockRulesService: RulesService = {
  listCategories: () => delay(loadPreview().categories, 200),
  listRules: () => delay(loadPreview().rules, 200),

  async setCategoryEnabled(id: FilterCategoryId, enabled: boolean) {
    const categories = loadPreview().categories.map((category) =>
      category.id === id ? { ...category, enabled } : category,
    );
    savePreview({ categories });
    return delay(categories, 140);
  },

  async createRule(input: Omit<CustomRule, "id" | "createdAt">) {
    const rule: CustomRule = { ...input, id: uid("rule"), createdAt: new Date().toISOString() };
    const rules = [rule, ...loadPreview().rules];
    savePreview({ rules });
    return delay(rules, 180);
  },

  async updateRule(id: string, patch: Partial<CustomRule>) {
    const rules = loadPreview().rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule));
    savePreview({ rules });
    return delay(rules, 180);
  },

  async deleteRule(id: string) {
    const rules = loadPreview().rules.filter((rule) => rule.id !== id);
    savePreview({ rules });
    return delay(rules, 180);
  },
};
