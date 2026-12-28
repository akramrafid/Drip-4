import { connection, NextResponse } from "next/server";
import { getUserLoyaltyBalance } from "@/lib/domain/promotions-service";
import { handleApiError, requireAuth } from "@/lib/http/request";

export async function GET() {
  await connection();
  try {
    const user = await requireAuth();
    const loyalty = getUserLoyaltyBalance(user.id);
    return NextResponse.json(loyalty);
  } catch (err) {
    return handleApiError(err);
  }
}
