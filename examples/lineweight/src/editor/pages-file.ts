// The file of three pages the editor page opens with `?pages`: an
// overview whose boxes link to the other two pages, one of them to an
// element there, and two pages that link back.

import type { DiagramFile } from '@drawsmith/core/file';

type Lang = 'en' | 'ar';

const WORDS = {
  en: {
    overview: 'Overview',
    checkout: 'Checkout',
    payments: 'Payments',
    shop: 'Shop',
    cart: 'Cart',
    pay: 'Pay',
    done: 'Order placed',
    card: 'Card check',
    bank: 'Bank',
    back: 'Back to the overview',
  },
  ar: {
    overview: 'نظرة عامة',
    checkout: 'إتمام الطلب',
    payments: 'المدفوعات',
    shop: 'المتجر',
    cart: 'السلة',
    pay: 'الدفع',
    done: 'تم الطلب',
    card: 'فحص البطاقة',
    bank: 'المصرف',
    back: 'العودة إلى النظرة العامة',
  },
};

/** The file, in the page's language. */
export function pagesFile(lang: Lang): DiagramFile {
  const w = WORDS[lang];
  return {
    version: 1,
    pages: [
      {
        id: 'overview',
        name: w.overview,
        doc: {
          version: 1,
          nodes: [
            { id: 'shop', label: w.shop, x: 40, y: 80, w: 160, h: 64 },
            {
              id: 'checkout',
              label: w.checkout,
              link: '#page=checkout',
              x: 280,
              y: 80,
              w: 160,
              h: 64,
            },
            {
              id: 'payments',
              label: w.payments,
              link: '#page=payments&element=card',
              x: 520,
              y: 80,
              w: 160,
              h: 64,
            },
          ],
          edges: [
            { id: 'e1', from: 'shop', to: 'checkout' },
            { id: 'e2', from: 'checkout', to: 'payments' },
          ],
        },
      },
      {
        id: 'checkout',
        name: w.checkout,
        doc: {
          version: 1,
          nodes: [
            { id: 'cart', label: w.cart, x: 40, y: 40, w: 160, h: 64 },
            { id: 'pay', label: w.pay, x: 40, y: 180, w: 160, h: 64 },
            { id: 'done', label: w.done, x: 40, y: 320, w: 160, h: 64 },
            {
              id: 'up',
              label: w.back,
              link: '#page=overview',
              shape: 'round',
              x: 300,
              y: 40,
              w: 200,
              h: 64,
            },
          ],
          edges: [
            { id: 'c1', from: 'cart', to: 'pay' },
            { id: 'c2', from: 'pay', to: 'done' },
          ],
        },
      },
      {
        id: 'payments',
        name: w.payments,
        doc: {
          version: 1,
          nodes: [
            { id: 'card', label: w.card, x: 40, y: 40, w: 160, h: 64 },
            { id: 'bank', label: w.bank, x: 1200, y: 900, w: 160, h: 64 },
            {
              id: 'home',
              label: w.back,
              link: '#page=overview',
              shape: 'round',
              x: 300,
              y: 40,
              w: 200,
              h: 64,
            },
          ],
          edges: [{ id: 'p1', from: 'card', to: 'bank' }],
        },
      },
    ],
  };
}
