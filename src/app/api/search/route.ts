import { searchProducts } from "../../../lib/products/search";
import { searchFoodShops } from "../../../lib/food/search";
import { parsePriceBound, parseSort } from "../../../lib/products/marketplace";
import { isSchemaBehindCode, schemaBehindCodeResponse } from "../../../lib/db-errors";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? "";
  const page = Number(url.searchParams.get("page") ?? 1);
  try {
    const [result, shops] = await Promise.all([
      searchProducts({
        query,
        category: url.searchParams.get("category") ?? "",
        subcategory: url.searchParams.get("sub") ?? "",
        label: url.searchParams.get("label") ?? "",
        page,
        sort: parseSort(url.searchParams.get("sort")),
        minPrice: parsePriceBound(url.searchParams.get("min")),
        maxPrice: parsePriceBound(url.searchParams.get("max")),
        inStock: url.searchParams.get("stock") === "1",
      }),
      // Food shops (and the dishes that matched) come with the first page of a search only.
      page > 1 ? Promise.resolve([]) : searchFoodShops(query).catch(() => []),
    ]);
    return Response.json({ ...result, shops }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (isSchemaBehindCode(error)) return schemaBehindCodeResponse(error, "GET /api/search");
    console.error("PRODUCT SEARCH ERROR:", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: "Search is temporarily unavailable." }, { status: 500 });
  }
}
