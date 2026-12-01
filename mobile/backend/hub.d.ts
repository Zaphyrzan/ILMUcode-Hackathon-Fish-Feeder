/** Local interface v1. A BLE implementation translates verified firmware packets into these records. */
export interface Reading {
  metric: string;
  value: number;
  unit: string;
  /** Unix milliseconds from a trusted device clock. */
  observed: number;
}
export interface NodeStatus {
  id: string;
  name: string;
  pond: string;
  reachable: boolean;
  unit: string;
  maximum: number;
  readings?: Reading[];
}
export interface FeedCommand {
  hub: string;
  node: string;
  /** Globally unique per confirmed operator action, reused on retry. */
  id: string;
  amount: number;
  unit: string;
}
export type Evidence = 'accepted' | 'completed' | 'failed';
export interface FeedEvent {
  /** Stable across reconnects and unique within the hub, including reboot epochs. */
  id: string;
  node: string;
  command: string | null;
  state: Evidence;
  observed: number | null;
}
export interface Schedule {
  /** Bit zero is Monday; minute is counted from local midnight. */
  days: number;
  minute: number;
  amount: number;
  unit: string;
  enabled: boolean;
  zone: 'Asia/Kuala_Lumpur';
}
export interface HubSession {
  hub: string;
  /** Set only after verifying peer identity and permission to control it. */
  authorized: boolean;
  scheduleSupported: boolean;
  clockValid: boolean;
  /** Full inventory plus one bounded page of new events. Poll until cursor stabilizes. */
  snapshot(cursor: string | null, signal: AbortSignal): Promise<{
    nodes: NodeStatus[]; events: FeedEvent[]; cursor: string | null;
  }>;
  /** Reject stale sessions; check reachability, pairing, unit and limit again at the hub.
   * Never enqueue a disconnected write for replay after reconnect. */
  feed(command: FeedCommand, signal: AbortSignal): Promise<{id: string; node: string; state: Evidence}>;
  writeSchedule(node: string,id: string,rule: Schedule,signal: AbortSignal): Promise<void>;
  readSchedule(node: string,id: string,signal: AbortSignal): Promise<Schedule | null>;
}
export interface HubAdapter {
  session(): HubSession | null;
}
