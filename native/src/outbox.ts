type Row = { exercise_name: string; set_number: number; weight: number | null; reps: number | null };
export function workoutPacket(
  user_id: string,
  day: string,
  title: string,
  rows: Row[],
  uuid: () => string,
) {
  const id = uuid(),
    performed_at = new Date().toISOString();
  return {
    session: { id, user_id, day, title, performed_at },
    sets: rows.map((r) => ({ ...r, id: uuid(), user_id, session_id: id, created_at: performed_at })),
  };
}
export type Packet = ReturnType<typeof workoutPacket>;
export const pendingPrefix = (uid: string) => "ironlog:pending:v1:" + uid + ":";
export async function deliver(
  uid: string,
  packet: Packet,
  put: (table: string, items: object[]) => Promise<void>,
) {
  if (
    packet.session.user_id !== uid ||
    !packet.sets.length ||
    packet.sets.some((r) => r.session_id !== packet.session.id || r.user_id !== uid)
  )
    throw Error("Inconsistent workout");
  await put("workout_sessions", [packet.session]);
  await put("set_logs", packet.sets);
}
