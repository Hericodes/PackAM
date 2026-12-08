import Image from "next/image";
import Link from "next/link";
import { HOME_HERO } from "../../config/home-promo";
import { productImageDeliveryUrl } from "../../lib/cloudinary-url";
import { Icon } from "../ui/Icon";

/** Where each photo sits in the stack: the first is the biggest; extra ones show only where there's room. */
const PHOTO_SLOTS = [
  "right-0 top-1/2 z-20 h-24 w-24 -translate-y-1/2 rotate-[4deg] sm:h-36 sm:w-36 lg:right-6 lg:h-44 lg:w-44",
  "right-16 top-2 z-10 h-16 w-16 -rotate-[8deg] sm:right-28 sm:top-3 sm:h-24 sm:w-24 lg:right-40 lg:h-28 lg:w-28",
  "hidden lg:block right-48 bottom-3 z-0 h-24 w-24 rotate-[-3deg] lg:right-[17rem]",
];

/**
 * The compact promotional banner: dark brown, white words, one yellow action. Words and links come from
 * config/home-promo.ts; the photos are real catalogue photos passed in by the page (none: words only).
 */
export function HeroBanner({ photos }: { photos: Array<{ url: string; name: string }> }) {
  const shown = photos.slice(0, PHOTO_SLOTS.length);
  return (
    <section aria-labelledby="home-hero" className="relative overflow-hidden rounded-3xl bg-packam-brown text-white">
      <div className="relative flex min-h-[10.5rem] items-center p-5 sm:min-h-[13rem] sm:p-7 lg:min-h-[15rem] lg:px-10">
        <div className={`relative z-30 min-w-0 ${shown.length ? "max-w-[62%] sm:max-w-[58%]" : "max-w-xl"}`}>
          <p className="text-[0.6875rem] font-black uppercase tracking-[0.12em] text-packam-yellow sm:text-xs">{HOME_HERO.eyebrow}</p>
          <h1 id="home-hero" className="mt-1.5 text-balance text-[1.375rem] font-black leading-[1.1] tracking-[-0.02em] sm:mt-2 sm:text-[2rem] lg:text-[2.5rem]">{HOME_HERO.title}</h1>
          <p className="mt-1.5 text-[0.8125rem] leading-5 text-white/75 sm:mt-2 sm:text-base">{HOME_HERO.body}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5">
            <Link href={HOME_HERO.cta.href} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-packam-yellow px-5 text-sm font-black text-packam-brown transition hover:bg-[#ffc933] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-12 sm:px-6 sm:text-[0.9375rem]">
              {HOME_HERO.cta.label} <Icon name="arrowRight" className="h-4 w-4" strokeWidth={2.4} />
            </Link>
            <Link href={HOME_HERO.secondary.href} className="hidden min-h-12 items-center rounded-full px-4 text-[0.9375rem] font-bold text-white/85 ring-1 ring-white/25 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:inline-flex">
              {HOME_HERO.secondary.label}
            </Link>
          </div>
        </div>
        {shown.length > 0 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-4 w-[40%] sm:right-7 lg:right-10">
            {shown.map((photo, index) => (
              <div key={photo.url} className={`absolute overflow-hidden rounded-2xl bg-white shadow-[0_18px_40px_-16px_rgba(0,0,0,0.7)] ring-4 ring-white/10 ${PHOTO_SLOTS[index]}`}>
                <Image src={productImageDeliveryUrl(photo.url)} alt="" fill sizes="(min-width: 1024px) 176px, (min-width: 640px) 144px, 96px" priority={index === 0} className="object-cover" />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
