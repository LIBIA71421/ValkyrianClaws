const whatsappPhone = '59157771146';

export function whatsappLink(message: string): string {
  return `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(message)}`;
}

export const whatsappUrl = whatsappLink('Hola, quiero consultar por un servicio de uñas.');
export const instagramUrl = 'https://instagram.com/valkyrian_claws';
