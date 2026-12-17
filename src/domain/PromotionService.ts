export interface PriceQuote {
  originalPrice: number;
  discount: number;
  total: number;
}

export class PromotionService {
  private readonly giftEligibleSets = new Set(['intermediate', 'exclusive']);
  private readonly discountRate = 0.15;

  quote(setId: string, basePrice: number, isGiftReservation: boolean): PriceQuote {
    if (!Number.isFinite(basePrice) || basePrice < 0) {
      throw new Error('El precio del set debe ser un monto válido.');
    }
    const discount = isGiftReservation && this.giftEligibleSets.has(setId)
      ? Math.round(basePrice * this.discountRate * 100) / 100
      : 0;
    return { originalPrice: basePrice, discount, total: basePrice - discount };
  }
}
