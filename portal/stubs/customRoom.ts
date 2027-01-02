/* Private rooms need a server, so the portal build does not offer them. */
export const createCustomRoom = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
export const joinCustomRoom = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
export const getCustomRoomState = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
export const startCustomMatch = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
export const rematchCustomRoom = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
export const leaveCustomRoom = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
export const updateCustomRoomPlayerStats = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
export const postCustomRoomEvent = async (_?: unknown) => ({ ok: false as const, error: "Not available offline" }) as any;
