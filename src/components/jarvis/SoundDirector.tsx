// Ties the sound engine to what really happens in the app (renders nothing):
//  - agent runs: an agent starts / finishes / fails → its signature plays;
//  - the reactor hum follows how many agents work and turns uneasy on an error;
//  - J.A.R.V.I.S.'s voice: the hum ducks while he speaks, the channel closes after.
// Reads the shared ["agents", "list"] query the dock and the nav already keep live.

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listAgents } from "@/lib/agents/runtime.functions";
import { useLiveTables } from "@/lib/realtime/useLiveTables";
import { LIVE_FALLBACK_MS } from "@/lib/realtime/liveTables";
import { audio } from "@/lib/audio/AudioEngine";
import { onSpeaking } from "@/lib/audio/speak";
import { agentEvents, agentSnapshot, humState, type AgentSnapshot } from "@/lib/audio/sfx/sfxMap";

/** At most this many signatures per update, this far apart (a burst stays readable). */
const MAX_MOTIFS = 2;
const MOTIF_GAP_MS = 650;

export function SoundDirector() {
  const fetchAgents = useServerFn(listAgents);
  useLiveTables("agents", "agent_runs");
  const { data: agents } = useQuery({
    queryKey: ["agents", "list"],
    queryFn: () => fetchAgents(),
    refetchInterval: LIVE_FALLBACK_MS,
  });

  const prev = useRef<AgentSnapshot | null>(null);
  useEffect(() => {
    if (!agents) return;
    const next = agentSnapshot(agents);
    const events = agentEvents(prev.current, next);
    prev.current = next;
    const h = humState(next);
    audio.setHumState(h.load, h.error);
    const timers = events
      .slice(0, MAX_MOTIFS)
      .map((ev, i) =>
        window.setTimeout(() => audio.play(ev.sfx, { agent: ev.agent }), i * MOTIF_GAP_MS),
      );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [agents]);

  useEffect(() => {
    let speaking = false;
    return onSpeaking((on) => {
      audio.duck(on);
      if (speaking && !on) audio.play("commClose");
      speaking = on;
    });
  }, []);

  useEffect(() => () => audio.duck(false), []);

  return null;
}
