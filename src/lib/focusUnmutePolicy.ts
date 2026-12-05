/** Stages are normalized to their semantic type when the room timeline loads. */
export function shouldConfirmFocusUnmute(input: {
  connected: boolean;
  micOn: boolean;
  silentRoom: boolean;
  stageType?: string;
  started: boolean;
  remaining: string;
}): boolean {
  return input.connected && !input.micOn && !input.silentRoom
    && input.stageType === "focus" && input.started
    && input.remaining !== "0:00";
}
