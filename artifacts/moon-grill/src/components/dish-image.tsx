import { useState } from "react";
import {
  CakeSlice, Coffee, Croissant, CupSoda, Fish, Flame, Gift, IceCreamCone, Pizza, Salad, Sandwich, Soup, UtensilsCrossed, Wheat,
} from "lucide-react";
import { img } from "@/lib/format";
import { cn } from "@/lib/utils";

const ICONS: Array<[RegExp, typeof Pizza]> = [
  [/pizza/i, Pizza],
  [/deal|buffet|iftar/i, Gift],
  [/burger|sandwich|shawarma|wrap|roll|zinger|patty|fast food/i, Sandwich],
  [/tea|coffee|kahwa|cappuccino/i, Coffee],
  [/ice cream|kulfa/i, IceCreamCone],
  [/shake|drink|juice|cola|pepsi|sprite|water|mojito|margarita|lemon|lime|colada|booster/i, CupSoda],
  [/soup|yakhni|chowmein|noodle|chinese|thai|bowl/i, Soup],
  [/salad|raita|vegetable/i, Salad],
  [/fish/i, Fish],
  [/naan|roti|paratha|tandoor/i, Croissant],
  [/mandi|biryani|pulao|rice|daig|chawal/i, Wheat],
  [/kunafa|cake|kheer|mutanjan|dessert|sweet/i, CakeSlice],
  [/bbq|boti|tikka|kabab|grill|steak|shinwari|karahi|handi/i, Flame],
];

/** A dish photo, or a tidy icon tile when there is no photo yet. Never shows the wrong dish. */
export function DishImage({ url, name, hint = "", className }: { url?: string | null; name: string; hint?: string; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (url && broken !== url)
    return <img src={img(url)} alt={name} loading="lazy" onError={() => setBroken(url)} className={cn("object-cover", className)} />;
  const Icon = (ICONS.find(([re]) => re.test(name)) ?? ICONS.find(([re]) => re.test(hint)))?.[1] ?? UtensilsCrossed;
  return (
    <div aria-hidden className={cn("grid place-items-center bg-[linear-gradient(135deg,hsl(39_78%_88%),hsl(24_60%_80%))] text-primary/70", className)}>
      <Icon className="h-2/5 w-2/5 max-h-16 max-w-16" strokeWidth={1.5} />
    </div>
  );
}
