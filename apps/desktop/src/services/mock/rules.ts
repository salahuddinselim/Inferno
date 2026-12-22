import type { RulesService } from "@/services/interfaces";
import type { CustomRule, FilterCategoryId, CategoriesResponse, RulesResponse } from "@/types";
import { delay, loadPreview, savePreview, uid } from "./storage";

export const mockRulesService: RulesService = {
  listCategories: () => delay({ categories: loadPreview().categories, source: "preview" }, 200),
  listRules: () => delay({ rules: loadPreview().rules, source: "preview" }, 200),

  async setCategoryEnabled(id: FilterCategoryId, enabled: boolean): Promise<CategoriesResponse> {
    const categories = loadPreview().categories.map((category) =>
      category.id === id ? { ...category, enabled } : category,
    );
    savePreview({ categories });
    return delay({ categories, source: "preview" }, 140);
  },

  async createRule(input: Omit<CustomRule, "id" | "createdAt">): Promise<RulesResponse> {
    const rule: CustomRule = { ...input, id: uid("rule"), createdAt: new Date().toISOString() };
    const rules = [rule, ...loadPreview().rules];
    savePreview({ rules });
    return delay({ rules, source: "preview" }, 180);
  },

  async updateRule(id: string, patch: Partial<CustomRule>): Promise<RulesResponse> {
    const rules = loadPreview().rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule));
    savePreview({ rules });
    return delay({ rules, source: "preview" }, 180);
  },

  async deleteRule(id: string): Promise<RulesResponse> {
    const rules = loadPreview().rules.filter((rule) => rule.id !== id);
    savePreview({ rules });
    return delay({ rules, source: "preview" }, 180);
  },
};
