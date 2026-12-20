import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListMenuItems } from "@workspace/api-client-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { erpApi } from "@/lib/erp-api";
import { rs } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Field } from "@/components/field";
import { Plus, Trash2, UtensilsCrossed, TrendingUp, Clock, X } from "lucide-react";

export default function RecipesPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);

  const { data: recipes = [], isLoading } = useQuery({
    queryKey: ["erp", "recipes"],
    queryFn: erpApi.getRecipes,
  });
  const { data: inventory } = useQuery({
    queryKey: ["erp", "inventory", null],
    queryFn: () => erpApi.getInventory(null),
  });
  const { data: menuItems = [] } = useListMenuItems();

  const [form, setForm] = useState({
    menuItemId: "",
    name: "",
    yieldServings: "1",
    prepTimeMinutes: "20",
    instructions: "",
    ingredients: [{ inventoryItemId: "", quantity: "0.25" }],
  });

  const createRecipe = useMutation({
    mutationFn: () =>
      erpApi.createRecipe({
        menuItemId: Number(form.menuItemId),
        name: form.name,
        yieldServings: Number(form.yieldServings) || 1,
        prepTimeMinutes: Number(form.prepTimeMinutes) || 20,
        instructions: form.instructions || null,
        ingredients: form.ingredients
          .filter((i) => i.inventoryItemId && Number(i.quantity) > 0)
          .map((i) => ({ inventoryItemId: Number(i.inventoryItemId), quantity: Number(i.quantity) })),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "recipes"] });
      setShowCreate(false);
      setForm({ menuItemId: "", name: "", yieldServings: "1", prepTimeMinutes: "20", instructions: "", ingredients: [{ inventoryItemId: "", quantity: "0.25" }] });
      toast({ title: "Recipe saved. Stock now goes down when this dish is ordered." });
    },
    onError: (e: Error) => toast({ title: "Recipe not saved", description: e.message, variant: "destructive" }),
  });

  const deleteRecipe = useMutation({
    mutationFn: (id: number) => erpApi.deleteRecipe(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "recipes"] });
      toast({ title: "Recipe removed" });
    },
  });

  const avgMargin =
    recipes.length > 0
      ? Math.round(recipes.reduce((s, r) => s + r.profitMarginPercent, 0) / recipes.length)
      : 0;
  const avgFoodCost =
    recipes.length > 0
      ? Math.round(recipes.reduce((s, r) => s + r.foodCostPercent, 0) / recipes.length)
      : 0;

  return (
    <AdminLayout
      title="Recipes"
      requiredPermission="recipes.manage"
      actions={
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" /> New Recipe
        </button>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Recipes</span>
            <UtensilsCrossed className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold">{recipes.length}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Stock goes down when the dish is ordered</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Average profit</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700">{avgMargin}%</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Of the selling price, after ingredients</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Average ingredient cost</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700">{avgFoodCost}%</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">28% to 38% is good</p>
        </div>
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-muted-foreground">Loading recipes...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {recipes.map((r) => (
            <Panel
              key={r.id}
              title={r.menuItemName}
              action={
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px]">{r.kitchenStation}</span>
                  <button
                    onClick={() => deleteRecipe.mutate(r.id)}
                    className="text-muted-foreground hover:text-rose-600"
                    title="Delete recipe"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              }
            >
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-4 gap-2 rounded-lg bg-muted/40 p-3 text-center">
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Price</p>
                    <p className="font-mono text-sm font-semibold">{rs(r.sellingPrice)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Ingredients</p>
                    <p className="font-mono text-sm font-semibold text-amber-700">{rs(r.costPerServing)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Profit</p>
                    <p className="font-mono text-sm font-semibold text-emerald-700">{rs(r.grossProfit)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Profit %</p>
                    <p className="font-mono text-sm font-semibold text-primary">{r.profitMarginPercent}%</p>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    Ingredients ({r.ingredients.length}) · Prep {r.prepTimeMinutes} mins
                  </p>
                  <div className="divide-y rounded-lg border text-xs">
                    {r.ingredients.map((ing) => (
                      <div key={ing.id} className="flex items-center justify-between px-3 py-2">
                        <span>{ing.inventoryItemName}</span>
                        <span className="font-mono text-muted-foreground">
                          {ing.quantity} {ing.unit} · <strong className="text-foreground">{rs(ing.lineCost)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {r.instructions && (
                  <div className="text-xs text-muted-foreground bg-muted/30 rounded-lg p-3">
                    <p className="font-semibold text-foreground mb-1">How to cook it</p>
                    <p>{r.instructions}</p>
                  </div>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">New recipe</h3>
              <button aria-label="Close" onClick={() => setShowCreate(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">Dish on the menu *</label>
                  <select
                    value={form.menuItemId}
                    onChange={(e) => {
                      const mi = menuItems.find((m) => m.id === Number(e.target.value));
                      setForm({ ...form, menuItemId: e.target.value, name: mi ? `${mi.name} Recipe` : form.name });
                    }}
                    className="w-full rounded-lg border px-3 py-2 bg-background"
                  >
                    <option value="">Choose a dish...</option>
                    {menuItems.map((m) => (
                      <option key={m.id} value={m.id}>{m.name} ({rs(m.basePrice)})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">Recipe name *</label>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Makes how many plates</label>
                  <input type="number" min={1} value={form.yieldServings} onChange={(e) => setForm({ ...form, yieldServings: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Cooking time (minutes)</label>
                  <input type="number" min={1} value={form.prepTimeMinutes} onChange={(e) => setForm({ ...form, prepTimeMinutes: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-medium">Ingredients for this many plates *</label>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, ingredients: [...form.ingredients, { inventoryItemId: "", quantity: "0.1" }] })}
                    className="text-primary hover:underline font-medium"
                  >
                    + Add Ingredient
                  </button>
                </div>
                <div className="space-y-2">
                  {form.ingredients.map((row, idx) => (
                    <div key={idx} className="flex items-end gap-2">
                      <Field label="Raw material" className="flex-1"><select
                        value={row.inventoryItemId}
                        onChange={(e) => {
                          const next = [...form.ingredients];
                          next[idx].inventoryItemId = e.target.value;
                          setForm({ ...form, ingredients: next });
                        }}
                        className="w-full rounded-lg border px-3 py-2 bg-background"
                      >
                        <option value="">Choose...</option>
                        {inventory?.items.map((inv) => (
                          <option key={inv.id} value={inv.id}>{inv.name} ({inv.unit} · {rs(inv.unitCost)})</option>
                        ))}
                      </select></Field>
                      <Field label="Amount"><input
                        type="number"
                        step="0.01"
                        value={row.quantity}
                        onChange={(e) => {
                          const next = [...form.ingredients];
                          next[idx].quantity = e.target.value;
                          setForm({ ...form, ingredients: next });
                        }}
                        className="block w-24 rounded-lg border px-3 py-2 bg-background"
                        placeholder="Amount"
                      /></Field>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block mb-1 font-medium">How to cook it</label>
                <textarea rows={3} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" placeholder="Write each step" />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button
                disabled={!form.menuItemId || !form.name.trim() || createRecipe.isPending}
                onClick={() => createRecipe.mutate()}
                className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                {createRecipe.isPending ? "Saving..." : !form.menuItemId ? "Choose a dish" : !form.name.trim() ? "Type a name" : "Save recipe"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
