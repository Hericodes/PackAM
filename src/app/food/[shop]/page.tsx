import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StudentNavbar } from "../../../components/student/StudentNavbar";
import { FoodMenu } from "../../../components/food/FoodMenu";
import { getFoodShop, getShopMenu } from "../../../lib/food/shops";
import { db } from "../../../lib/db";
import { readDeliveryTierQuotes } from "../../../lib/delivery-tier-store";
import { deliveryPriceSummary } from "../../../lib/delivery-tiers";
import { ShareButton } from "../../../components/share/ShareButton";
import { productImageDeliveryUrl } from "../../../lib/cloudinary-url";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ shop: string }> }): Promise<Metadata> {
  const shop = await getFoodShop((await params).shop);
  if (!shop) return { title: "Food" };
  const description = `Order from ${shop.name} on PackAM and get it delivered on OOU campus 🍲`;
  return { title: `${shop.name} · Food`, description, openGraph: { title: `${shop.name} · PackAM Food`, description, ...(shop.imageUrl ? { images: [{ url: productImageDeliveryUrl(shop.imageUrl) }] } : {}) } };
}

export default async function FoodShopPage({ params }: { params: Promise<{ shop: string }> }) {
  const shop = await getFoodShop((await params).shop);
  if (!shop) notFound();
  const [menu, quotes] = await Promise.all([getShopMenu(shop.id), readDeliveryTierQuotes(db)]);
  return (
    <main className="min-h-screen pb-10">
      <StudentNavbar />
      <div className="packam-container pt-3 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <Link href="/food" className="inline-flex min-h-10 items-center text-sm font-bold text-black/55 hover:text-black">← All food shops</Link>
          <ShareButton path={`/food/${shop.id}`} title={`${shop.name} on PackAM`} text={`Hungry? Order from ${shop.name} on PackAM, delivered on campus 🍲`} />
        </div>
        <FoodMenu shop={shop} menu={menu} delivery={deliveryPriceSummary(quotes.quotes)} />
      </div>
    </main>
  );
}
