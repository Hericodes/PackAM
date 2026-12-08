import { SEARCH_PLACEHOLDER } from "../../config/home-promo";
import { DeliveryArea } from "../student/DeliveryArea";
import { Icon } from "../ui/Icon";

/**
 * The homepage search: where PackAM delivers (phones and tablets; laptops have it in the header), then one wide
 * search box. A plain GET form to Explore, which searches products, categories and food shops as you type.
 */
export function HomeSearchBar() {
  return (
    <div>
      <div className="mb-2 lg:hidden">
        <DeliveryArea variant="inline" />
      </div>
      <form action="/search" role="search" className="flex items-center gap-2 rounded-2xl border border-black/10 bg-white p-1.5 shadow-[0_1px_2px_rgba(36,22,0,0.05)] transition focus-within:border-black focus-within:shadow-[0_0_0_3px_rgba(255,185,0,0.45)]">
        <label htmlFor="home-search" className="sr-only">Search PackAM</label>
        <Icon name="search" className="ml-2.5 h-5 w-5 text-black/45" />
        <input
          id="home-search"
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder={SEARCH_PLACEHOLDER}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-black/45"
        />
        <button type="submit" className="min-h-11 shrink-0 rounded-xl bg-packam-yellow px-4 text-sm font-black text-packam-brown transition hover:bg-packam-yellow-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black sm:px-6">
          Search
        </button>
      </form>
    </div>
  );
}
