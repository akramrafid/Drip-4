import { desc } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/db";
import { orders, users } from "@/db/schema";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { handleApiError, requirePermission } from "@/lib/http/request";

export async function GET(request: Request) {
  await connection();
  try {
    await requirePermission("customers:read");
    ensureSeededOnce();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim().toLowerCase() || "";

    const db = getDb();
    const allUsers = db.select().from(users).orderBy(desc(users.createdAt)).all();
    const allOrders = db.select().from(orders).orderBy(desc(orders.createdAt)).all();

    // Aggregate by email across registered customers and guest orders
    const customerMap = new Map<
      string,
      {
        id: string | null;
        email: string;
        fullName: string;
        phone: string | null;
        registered: boolean;
        orderCount: number;
        totalSpentMinor: number;
        lastOrderAt: string | null;
        createdAt: string;
      }
    >();

    for (const u of allUsers) {
      if (u.role !== "customer") continue;
      customerMap.set(u.email.toLowerCase(), {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        registered: true,
        orderCount: 0,
        totalSpentMinor: 0,
        lastOrderAt: null,
        createdAt: u.createdAt,
      });
    }

    for (const o of allOrders) {
      const key = o.customerEmail.toLowerCase();
      const existing = customerMap.get(key) ?? {
        id: o.userId,
        email: o.customerEmail,
        fullName: o.customerName,
        phone: o.customerPhone,
        registered: Boolean(o.userId),
        orderCount: 0,
        totalSpentMinor: 0,
        lastOrderAt: null,
        createdAt: o.createdAt,
      };
      existing.orderCount += 1;
      if (o.status !== "cancelled" && o.status !== "failed" && o.status !== "refunded") {
        existing.totalSpentMinor += o.totalMinor;
      }
      if (!existing.lastOrderAt || o.createdAt > existing.lastOrderAt) {
        existing.lastOrderAt = o.createdAt;
      }
      if (!existing.phone && o.customerPhone) {
        existing.phone = o.customerPhone;
      }
      customerMap.set(key, existing);
    }

    let customers = [...customerMap.values()].sort(
      (a, b) => b.totalSpentMinor - a.totalSpentMinor || b.orderCount - a.orderCount,
    );

    if (q) {
      customers = customers.filter((c) =>
        `${c.fullName} ${c.email} ${c.phone ?? ""}`.toLowerCase().includes(q),
      );
    }

    return NextResponse.json({ customers });
  } catch (err) {
    return handleApiError(err);
  }
}
