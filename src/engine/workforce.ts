export const COURIER_JOB_ID = 'courier';
export const MAX_ACTIVE_COURIERS = 16;

export function getCourierJobCapacity(population: number): number {
  const residents = Number.isFinite(population) ? Math.max(0, Math.floor(population)) : 0;
  return Math.min(MAX_ACTIVE_COURIERS, Math.max(1, Math.floor(residents / 3)));
}
