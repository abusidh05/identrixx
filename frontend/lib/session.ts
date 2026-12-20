// Stores the administrator session in sessionStorage (cleared when the tab closes).

const KEY = "identrix.session";

export interface Session {
  token: string;
  username: string;
  expiresAt: string;
}

export function saveSession(session: Session): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(KEY, JSON.stringify(session));
}

export function loadSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      clearSession();
      return null;
    }
    return session;
  } catch {
    clearSession();
    return null;
  }
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(KEY);
}

// Hand-off from the Credentials page to the access simulator.
const SIM_KEY = "identrix.simulator";

export interface SimulatorHandoff {
  agentId: string;
  token: string;
  scope: string;
}

export function saveSimulatorHandoff(data: SimulatorHandoff): void {
  window.sessionStorage.setItem(SIM_KEY, JSON.stringify(data));
}

export function takeSimulatorHandoff(): SimulatorHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(SIM_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(SIM_KEY);
    return JSON.parse(raw) as SimulatorHandoff;
  } catch {
    return null;
  }
}
