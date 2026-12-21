import { describe, expect, it } from 'vitest';
import { WORK_STAGES, COURIER_ALERT_STAGES, type StageOrder } from '@/lib/workStages';

const stage = (key: string) => WORK_STAGES.find((s) => s.key === key)!;
const order = (o: Partial<StageOrder>): StageOrder => ({ status: 'shipped', ...o });

describe('dashboard card filters', () => {
  it('Delivered today shows only orders that became delivered today', () => {
    expect(stage('delivered_today').match(order({ status: 'delivered', delivered_today: true }))).toBe(true);
    expect(stage('delivered_today').match(order({ status: 'delivered', delivered_today: false }))).toBe(false);
    expect(stage('delivered_today').match(order({ status: 'delivered' }))).toBe(false);
  });

  it('Courier alerts gathers every alert queue plus courier notes, and nothing else', () => {
    const alerts = stage('courier_alerts');
    expect(alerts.match(order({ courier_stage: 'delivery_pending' }))).toBe(true);
    expect(alerts.match(order({ courier_stage: 'returning' }))).toBe(true);
    expect(alerts.match(order({ courier_stage: 'unknown' }))).toBe(true);
    expect(alerts.match(order({ courier_stage: 'in_transit', courier_note: true }))).toBe(true);
    expect(alerts.match(order({ courier_stage: 'in_transit' }))).toBe(false);
    expect(alerts.match(order({ status: 'delivered' }))).toBe(false);
    for (const k of COURIER_ALERT_STAGES) expect(WORK_STAGES.some((s) => s.key === k)).toBe(true);
  });
});
