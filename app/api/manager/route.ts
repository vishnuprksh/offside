import { NextRequest, NextResponse } from "next/server";
import { fetchFplJson } from "@/lib/fpl";

export async function GET(req: NextRequest) {
  const teamId = req.nextUrl.searchParams.get("teamId");
  if (!teamId || !teamId.trim()) return NextResponse.json({ error: "teamId required" }, { status: 400 });
  try {
    const entryId = parseInt(teamId, 10);
    const [manager, history] = await Promise.all([
      fetchFplJson(`entry/${entryId}/`),
      fetchFplJson(`entry/${entryId}/history/`),
    ]);
    const calculatedSeasonPoints = (history.current ?? []).reduce(
      (total: number, gameweek: { points?: number; event_transfers_cost?: number }) =>
        total + Number(gameweek.points ?? 0) - Number(gameweek.event_transfers_cost ?? 0),
      0
    );
    return NextResponse.json({ manager, calculatedSeasonPoints });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 404 });
  }
}
