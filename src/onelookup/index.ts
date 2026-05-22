import type { EndpointType } from "../lib/envelope";
import type { ShapeBuilder } from "./types";

/**
 * Registry of 1Lookup shape builders, keyed by endpoint. Routes wire
 * `oneLookupShape: shapeBuilders[endpoint]`; the parity test iterates the keys.
 * Builders are added here as each endpoint is implemented.
 */
export const shapeBuilders: Partial<Record<EndpointType, ShapeBuilder<never>>> = {};
