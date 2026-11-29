import type { SupabaseClient } from "@supabase/supabase-js";
import { TrackSource } from "livekit-server-sdk";

export function cameraRestrictionMinutes(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1440 ? value : null;
}

export async function readCameraRestriction(sb: SupabaseClient, sessionId: string, userId: string) {
  const { data, error } = await sb.from("room_camera_restrictions")
    .select("expires_at").eq("session_id", sessionId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data?.expires_at ? String(data.expires_at) : null;
}

export const ordinaryMediaSources = [
  TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO,
];

export function allowedRoomMediaSources(microphoneLocked: boolean, cameraLocked: boolean) {
  return ordinaryMediaSources.filter(source =>
    (!microphoneLocked || source !== TrackSource.MICROPHONE) &&
    (!cameraLocked || source !== TrackSource.CAMERA));
}
