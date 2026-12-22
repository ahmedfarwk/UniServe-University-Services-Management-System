import { can } from "./capabilities";
import type { Actor } from "./request-rules";

/**
 * Service-level rules (design §5, §7, US-12). Pure: over facts read from the database inside
 * the transaction that acts on them, never over values sent by the browser.
 */
export type ServiceFacts = {
  isActive: boolean;
  /** Every request ever made for it, open or closed. */
  requestCount: number;
};

export type ServiceActions = {
  /** Name, description and whether it needs a location. */
  edit: boolean;
  /**
   * Fixed once the service has any request: its requests' department is derived through the
   * category, so moving it would silently re-route them (design §5).
   */
  changeCategory: boolean;
  activate: boolean;
  deactivate: boolean;
};

const NONE: ServiceActions = {
  edit: false,
  changeCategory: false,
  activate: false,
  deactivate: false,
};

/** What `actor` may do to a Service. Services are never deleted (design §5). */
export function serviceActions(actor: Pick<Actor, "role">, service: ServiceFacts): ServiceActions {
  if (!can(actor.role, "manageServicesAndUsers")) return NONE;
  return {
    edit: true,
    changeCategory: service.requestCount === 0,
    activate: !service.isActive,
    deactivate: service.isActive,
  };
}
