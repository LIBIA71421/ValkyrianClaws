import { describe, expect, it } from 'vitest';
import { PromotionService } from './PromotionService';

describe('PromotionService', () => {
  const promotions = new PromotionService();

  it('aplica 15% solo a sets Intermedio y Exclusivo reservados como regalo', () => {
    expect(promotions.quote('intermediate', 250, true)).toEqual({
      originalPrice: 250,
      discount: 37.5,
      total: 212.5,
    });
    expect(promotions.quote('exclusive', 300, true).total).toBe(255);
    expect(promotions.quote('premium', 200, true).total).toBe(200);
    expect(promotions.quote('exclusive', 300, false).total).toBe(300);
  });
});
