import { vi } from "vitest";

/** Attend que `check` passe. La seconde de vitest ne suffit pas toujours aux machines de GitHub. */
export const eventually = <T>(check: () => T | Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000 });
