import { NextResponse } from "next/server";
import { getHydratedCart, getOrCreateCart } from "@/lib/domain/cart-service";
import { getStoreSettingsMap } from "@/lib/domain/catalog-service";
import { isFeatureEnabled } from "@/lib/domain/feature-flags";
import { reserveStockForSession } from "@/lib/domain/inventory";
import { takeLimit } from "@/lib/http/rate-limit";
import {
  assertSameOrigin,
  getCurrentUser,
  getGuestCartToken,
  handleApiError,
  setGuestCartCookie,
} from "@/lib/http/request";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await takeLimit(request, "bag", "reserve");
    if (!isFeatureEnabled("checkout_reservations_enabled", true)) {
      return NextResponse.json({ reserved: false, disabled: true });
    }

    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const { cartId, guestToken: resolvedGuest, createdGuestToken } = getOrCreateCart({
      userId: user?.id,
      guestToken,
    });
    const cart = getHydratedCart(cartId);
    if (cart.items.length === 0) {
      return NextResponse.json({ reserved: false, reservedCount: 0 });
    }

    const settings = getStoreSettingsMap();
    const ttlMinutes = Number(settings.reservation_ttl_minutes || 15);
    const sessionKey = user?.id ?? resolvedGuest ?? cartId;

    const result = reserveStockForSession({
      sessionKey,
      items: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      ttlMinutes,
    });

    const res = NextResponse.json({ reserved: true, ...result });
    if (createdGuestToken) setGuestCartCookie(res, createdGuestToken);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
