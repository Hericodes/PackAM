import Link from "next/link";
import { Icon } from "../ui/Icon";

/** One heading style for every homepage section, with an optional "See all". */
export function SectionHeader({ id, title, subtitle, href, linkLabel = "See all" }: { id: string; title: string; subtitle?: string | null; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3 sm:mb-4">
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-black leading-tight tracking-[-0.01em] sm:text-xl">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[0.8125rem] text-black/55 sm:text-sm">{subtitle}</p>}
      </div>
      {href && (
        <Link href={href} className="inline-flex min-h-10 shrink-0 items-center gap-0.5 rounded-full px-2 text-sm font-bold text-black/65 transition hover:bg-black/[0.04] hover:text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-black">
          {linkLabel} <Icon name="chevronRight" className="h-4 w-4" strokeWidth={2.4} />
        </Link>
      )}
    </div>
  );
}
