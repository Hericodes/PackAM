import Link from "next/link";
import { categoryDisplay } from "../../lib/products/category-display";
import { marketplaceHref } from "../../lib/products/marketplace";

type Tile = { key: string; name: string; href: string; icon: string; tint: string };

/**
 * Compact shopping categories: food shops first, then the marketplace categories that have something to buy (in the
 * admin's order), then Printing, which has its own upload-and-pay flow. Four to a row on phones.
 */
export function CategoryGrid({ categories, hasFood }: { categories: Array<{ name: string; slug: string }>; hasFood: boolean }) {
  const printing = categoryDisplay("printing");
  const tiles: Tile[] = [
    ...(hasFood ? [{ key: "food", name: "Food shops", href: "/food", icon: "🍛", tint: "#fff1d6" }] : []),
    ...categories.map((category) => {
      const display = categoryDisplay(category.slug);
      return { key: category.slug, name: category.name, href: marketplaceHref("", category.slug), icon: display.icon, tint: display.tint };
    }),
    { key: "printing", name: "Printing", href: "/printing", icon: printing.icon, tint: printing.tint },
  ];
  return (
    <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-6 lg:grid-cols-8">
      {tiles.map((tile) => (
        <li key={tile.key}>
          <Link href={tile.href} className="group flex flex-col items-center gap-1.5 rounded-xl p-0.5 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
            <span aria-hidden="true" className="flex aspect-square w-full max-w-[4.25rem] items-center justify-center rounded-2xl ring-1 ring-black/[0.05] transition group-hover:ring-black/20" style={{ background: tile.tint }}>
              <span className="text-[1.625rem] leading-none sm:text-[1.875rem]">{tile.icon}</span>
            </span>
            <span className="line-clamp-2 text-[0.6875rem] font-bold leading-tight text-black/80 sm:text-xs">{tile.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
