/**
 * Phase 3C-A order lifecycle (calling workflow, durable courier booking, Waiting for Pickup).
 * Stays false until the Phase 3C-A database migration and courier function are promoted together;
 * while false every screen keeps the existing behaviour.
 */
export const LIFECYCLE_3C_ENABLED = false;

/**
 * Phase 3C-A Extended courier operations (parcel tracking, rider, COD history, return receipt).
 * Needs LIFECYCLE_3C_ENABLED plus its own migration and the updated courier-webhook / sync functions.
 */
export const COURIER_OPS_ENABLED = false;
export const courierOpsActive = () => LIFECYCLE_3C_ENABLED && COURIER_OPS_ENABLED;

/**
 * Follow-up calls (self-hosted backend): staff move a Pending order to the Follow-up calls queue with
 * the next call time (orders.call_status / follow_up_at via the staff_set_follow_up RPC). Independent of
 * the rest of Phase 3C-A; the order stays Pending.
 */
export const FOLLOW_UP_ENABLED = true;
