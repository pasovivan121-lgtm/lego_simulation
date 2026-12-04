import {
  BoardId,
  DiyComponentConfig,
  DiyComponentKind,
  PinCapability,
  PinConflict,
} from './hardwareTypes';
import { getBoard, ioPinsOf } from './boards';
import { getComponentDef } from './parts';

/** Is `pinId` on `boardId` already claimed by another component role? */
export function findPinConflicts(components: DiyComponentConfig[]): PinConflict[] {
  const owners = new Map<string, string[]>();
  for (const comp of components) {
    for (const [role, pinId] of Object.entries(comp.pins)) {
      if (!pinId) continue;
      const list = owners.get(pinId) ?? [];
      list.push(`${comp.name} · ${role}`);
      owners.set(pinId, list);
    }
  }
  return Array.from(owners.entries())
    .filter(([, list]) => list.length > 1)
    .map(([pin, list]) => ({ pin, owners: list }));
}

/** Role capability problems (e.g. a PWM role wired to an analog-only pin). */
export function findCapabilityProblems(
  boardId: BoardId,
  components: DiyComponentConfig[]
): string[] {
  const board = getBoard(boardId);
  const problems: string[] = [];
  for (const comp of components) {
    const def = getComponentDef(comp.kind);
    for (const role of def.roles) {
      const pinId = comp.pins[role.key];
      if (!pinId) {
        problems.push(`${comp.name}: ${role.label} is not wired`);
        continue;
      }
      const pin = board.pins.find((p) => p.id === pinId);
      if (!pin) {
        problems.push(`${comp.name}: pin ${pinId} does not exist on ${board.name}`);
        continue;
      }
      const ok =
        pin.caps.includes(role.want) ||
        (role.want === 'pwm' && pin.caps.includes('digital')) ||
        (role.want === 'analog' && pin.caps.includes('analog'));
      if (!ok) {
        problems.push(
          `${comp.name}: ${role.label} needs ${role.want.toUpperCase()} but ${pinId} has no ${role.want} support`
        );
      }
    }
  }
  return problems;
}

/** Pick the first free pin on the board that satisfies the capability. */
export function pickPin(boardId: BoardId, want: PinCapability, taken: Set<string>): string {
  // D0/D1 are the hardware UART on the Uno/Nano — never auto-assign them.
  const reserved = new Set(
    boardId === 'arduino-uno' || boardId === 'arduino-nano' ? ['D0', 'D1'] : []
  );
  const free = (id: string) => !taken.has(id) && !reserved.has(id);
  const candidates = ioPinsOf(boardId, want).filter((p) => free(p.id));
  // Prefer dedicated pins first, then generic digital fallbacks.
  const ordered = [
    ...candidates,
    ...ioPinsOf(boardId, 'digital').filter(
      (p) => free(p.id) && !candidates.some((c) => c.id === p.id)
    ),
  ];
  return ordered[0]?.id ?? '';
}

/** Build a complete, conflict-free wiring for the given components. */
export function autoWire(
  boardId: BoardId,
  kinds: { id: string; kind: DiyComponentKind; name: string; mount?: DiyComponentConfig['mount'] }[]
): DiyComponentConfig[] {
  const taken = new Set<string>();
  return kinds.map((entry) => {
    const def = getComponentDef(entry.kind);
    const pins: Record<string, string> = {};
    for (const role of def.roles) {
      const pinId = pickPin(boardId, role.want, taken);
      if (pinId) taken.add(pinId);
      pins[role.key] = pinId;
    }
    return {
      id: entry.id,
      kind: entry.kind,
      name: entry.name,
      pins,
      mount: entry.mount ?? 'robot-top',
      offsetMm: [0, 0, 0],
      rotationDeg: 0,
      params: (
        entry.kind === 'potentiometer'
          ? { potValue: 512 }
          : entry.kind === 'tcrt5000-array'
          ? { spacingMm: 12 }
          : undefined
      ) as Record<string, number> | undefined,
    };
  });
}

/** Re-wire one component with the next free pins (used by the "auto" button). */
export function autoWireOne(
  boardId: BoardId,
  kind: DiyComponentKind,
  components: DiyComponentConfig[],
  selfId: string
): Record<string, string> {
  const taken = new Set<string>();
  for (const comp of components) {
    if (comp.id === selfId) continue;
    Object.values(comp.pins).forEach((p) => p && taken.add(p));
  }
  const def = getComponentDef(kind);
  const pins: Record<string, string> = {};
  for (const role of def.roles) {
    const pinId = pickPin(boardId, role.want, taken);
    if (pinId) taken.add(pinId);
    pins[role.key] = pinId;
  }
  return pins;
}

/** Which component/role owns a physical pin (the runtime uses this for reads). */
export function ownerOfPin(
  components: DiyComponentConfig[],
  pinId: string
): { component: DiyComponentConfig; role: string } | null {
  for (const component of components) {
    for (const [role, pin] of Object.entries(component.pins)) {
      if (pin === pinId) return { component, role };
    }
  }
  return null;
}
