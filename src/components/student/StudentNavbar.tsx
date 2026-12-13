import Link from "next/link";
import { auth } from "../../auth";
import { NotificationBell } from "../notifications/NotificationBell";
import { PackAMLogo } from "../brand/PackAMLogo";
import { Icon } from "../ui/Icon";
import { bottomNavItemsFor, navItemsFor, type NavRole } from "./nav-items";
import { StudentCartButton } from "./StudentCartButton";
import { CashbackBalance } from "./CashbackBalance";
import { InstallAppButton } from "../pwa/InstallAppButton";
import { StudentMobileMenu } from "./StudentMobileMenu";
import { StudentNavLinks } from "./StudentNavLinks";
import { StudentProfileMenu } from "./StudentProfileMenu";
import { OrderingHoursNotice } from "../ordering/OrderingHoursNotice";
import { SiteStatusBanner } from "../site/SiteStatusBanner";
import { orderingClock } from "../../lib/ordering-hours";
import { BottomNav } from "./BottomNav";
import { DeliveryArea } from "./DeliveryArea";
import { HeaderSearch } from "./HeaderSearch";
import { countPayableCustomOrders } from "../../lib/custom-orders/custom-order-store";

const ROLE_LABELS = { STUDENT: "Student account", RUNNER: "Runner account", ADMIN: "Operations" } as const;

type SessionUser = { name?: string | null; email?: string | null; role?: NavRole } | undefined;

/** Shared by every header that shows the profile / mobile menus, so they label the user the same way. */
export function menuUserFor(user: SessionUser) {
  if (!user) return null;
  const displayName = user.name?.trim() || user.email?.trim() || "Student";
  return { displayName, initial: displayName.charAt(0).toUpperCase(), roleLabel: user.role ? ROLE_LABELS[user.role] : "Signed in" };
}

/**
 * The one marketplace header, on the homepage and every shopping page: logo, where PackAM delivers, the main
 * destinations (tablets and up), notifications, the cart with its live count, and the account menus. Under it, the
 * site-status and ordering-hours notices; on phones, the fixed bottom bar.
 */
export async function StudentNavbar() {
  const session = await auth();
  const user = session?.user;
  const role: NavRole = user?.role ?? null;
  const { primary, secondary } = navItemsFor(role);
  // A dot on Orders when a custom order price is ready to pay.
  const customOrderReady = role === "STUDENT" && user?.id ? (await countPayableCustomOrders(user.id)) > 0 : false;
  const bottomItems = bottomNavItemsFor(role, { customOrderReady });
  const menuUser = menuUserFor(user);
  // Students and visitors see when ordering is closed; runners and operations don’t need it.
  const showOrderingHours = role === null || role === "STUDENT";
  // Visitors see the cart too: it leads to sign-in and back.
  const showCart = role === null || role === "STUDENT" || role === "ADMIN";

  return (
    <>
    <header className="sticky top-0 z-50 border-b border-black/[0.07] bg-[#fffbf1]/90 backdrop-blur-md">
      <div className="packam-container flex h-14 items-center gap-2 sm:h-16 lg:gap-3 xl:h-[72px]">
        <Link
          href="/"
          aria-label="PackAM home"
          className="shrink-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black"
        >
          <PackAMLogo width={76} priority className="max-sm:w-[68px] xl:w-[84px]" />
        </Link>

        <div className="hidden min-w-0 lg:block">
          <DeliveryArea variant="header" />
        </div>

        <StudentNavLinks items={primary} />

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
          <HeaderSearch />
          <span className="hidden sm:flex"><InstallAppButton /></span>
          {role === "STUDENT" && user?.id && <CashbackBalance userId={user.id} />}
          {user && <NotificationBell />}
          {showCart && <StudentCartButton />}
          {!user && (
            <div className="hidden items-center gap-1.5 md:flex">
              <Link href="/login" className="inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm font-bold transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
                <Icon name="user" className="h-[18px] w-[18px]" />
                Log in
              </Link>
              <Link href="/register" className="inline-flex min-h-11 items-center rounded-full bg-packam-yellow px-4 text-sm font-black text-packam-brown transition hover:bg-packam-yellow-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">Sign up</Link>
            </div>
          )}
          {menuUser && <StudentProfileMenu displayName={menuUser.displayName} initial={menuUser.initial} roleLabel={menuUser.roleLabel} items={secondary} />}
          <StudentMobileMenu user={menuUser} primary={primary} secondary={secondary} />
        </div>
      </div>
    </header>
    <SiteStatusBanner />
    {showOrderingHours && <OrderingHoursNotice clock={orderingClock()} />}
    {bottomItems && <BottomNav items={bottomItems} />}
    </>
  );
}
