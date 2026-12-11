import type { RouteAdvice, SessionState } from "../core/types.js";

/**
 * Engines only advise. They must not apply floors, no-switch rules, or cost vetoes.
 * Policy runs after advise() and may reject or raise the answer.
 */
export interface RoutingEngine {
	readonly id: "engine-a" | "engine-b";
	advise(state: SessionState): RouteAdvice | null | Promise<RouteAdvice | null>;
}
