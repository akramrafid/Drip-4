import { connection, NextResponse } from "next/server";
import { exportCustomerPrivacyData } from "@/lib/domain/auth";
import { handleApiError, requireAuth } from "@/lib/http/request";

export async function GET() {
  await connection();
  try {
    const user = await requireAuth();
    const payload = exportCustomerPrivacyData(user.id);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="drip4-account-data-${user.id.slice(0, 8)}.json"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
