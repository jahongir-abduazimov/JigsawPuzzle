# Jumboq — jigsaw puzzle (Next.js)

```
npm install
npm run dev     # http://localhost:3000
```

- `public/puzzles/` — 100 ta rasm (Unsplash, picsum.photos orqali), ro'yxati `lib/images.ts`
- `lib/engine.ts` — canvas dvigatel (sudrash, ulanish, zoom), `lib/shape.ts` — bo'lak shakllari
- Yuklangan rasmlar IndexedDB'da, o'yin holati va rekordlar localStorage'da saqlanadi

Tugmalar: G — fonda rasm, E — faqat chekkalar, P — asl rasm, S — tarqatish, F — moslash, +/− — zoom.
Bo'sh joyni sudrash — doskani surish, g'ildirak/pinch — zoom.
