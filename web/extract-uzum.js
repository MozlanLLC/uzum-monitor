(() => {
  // Читает карточку ОСНОВНОГО товара на странице uzum.uz (мобильная и настольная вёрстка).
  // Начиная с приложения 1.0.12 и расширения 1.0.12 используется этот файл. Старый extract.js оставлен без
  // изменений для приложений до 1.0.11: им новое чтение цены без карты пришло бы раньше защиты от ложного
  // уведомления «Цена выросла», которая есть только в новой сборке.
  // Блоки находятся по data-test-id, поэтому «похожие товары» в результат не попадают.
  // С декабря 2026 Uzum при устаревшем входе перекидывает страницу товара на id.uzum.uz/api/auth/redirect,
  // и та застревает с ответом {"status":"conflict"}. Сам сайт обновляет вход скриптом на главной странице.
  // Поэтому: со страницы id.uzum.uz идём на главную, ждём обновления входа и возвращаемся к товару.
  // Куда вернуться, помним в window.name — оно сохраняется при переходах в той же вкладке. Не больше 2 раз за 3 минуты.
  {
    let st = null;
    try { if ((window.name || '').indexOf('pm-sso:') === 0) st = JSON.parse(window.name.slice(7)); } catch (e) { st = null; }
    if (st && Date.now() - st.t > 180000) st = null;
    if (location.hostname === 'id.uzum.uz') {
      let target = '';
      try { target = new URL(location.href).searchParams.get('redirectUrl') || ''; } catch (e) { /* нет адреса */ }
      if (document.readyState === 'complete' && /^https:\/\/uzum\.uz\//.test(target) && (!st || !st.back) && (!st || st.n < 2)) {
        window.name = 'pm-sso:' + JSON.stringify({ back: target, n: (st ? st.n : 0) + 1, t: Date.now(), at: Date.now() });
        location.replace('https://uzum.uz/ru');
      }
      return JSON.stringify({ href: location.href, ready: document.readyState, name: '', relogin: true });
    }
    if (st && st.back && location.hostname === 'uzum.uz') {
      // две куки access_token с разными доменами сбивают сайт с толку — убираем обе, сайт поставит заново
      if (!st.wiped && (document.cookie.match(/(?:^|;\s*)access_token=/g) || []).length > 1) {
        for (const d of ['', '; domain=uzum.uz', '; domain=.uzum.uz']) {
          for (const pth of ['/', '/ru', '/uz']) document.cookie = 'access_token=; max-age=0; path=' + pth + d;
        }
        st.wiped = 1; window.name = 'pm-sso:' + JSON.stringify(st);
      }
      let fresh = false;
      try {
        const part = (localStorage.getItem('auth_sdk_access_token') || '').split('.')[1];
        fresh = !!part && JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 > Date.now() + 60000;
      } catch (e) { /* ключа нет — просто подождём */ }
      const waited = Date.now() - st.at;
      if (document.readyState === 'complete' && ((fresh && waited > 2500) || waited > 8000)) {
        const back = st.back;
        window.name = 'pm-sso:' + JSON.stringify({ n: st.n, t: st.t });
        location.replace(back);
      }
      return JSON.stringify({ href: location.href, ready: document.readyState, name: '', relogin: true });
    }
  }

  const q = s => document.querySelector('[data-test-id="' + s + '"]');
  const qa = s => [...document.querySelectorAll('[data-test-id="' + s + '"]')];
  const meta = p => { const m = document.querySelector('meta[property="' + p + '"]'); return m ? (m.content || '') : ''; };
  const num = t => { const m = (t || '').replace(/[\s   ]/g, '').match(/\d+/); return m ? parseInt(m[0], 10) : null; };
  const txt = e => e ? (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim() : '';

  const nameEl = q('text__product-name');
  const priceEl = q('text__product-price');
  let price = priceEl ? num(txt(priceEl)) : null;

  let oldPrice = null;
  const oldEl = q('text__product-old-price');
  if (oldEl) {
    const n = num(txt(oldEl));
    if (n && price && n > price) oldPrice = n;
  } else if (priceEl && price) {
    const box = priceEl.closest('.price') || priceEl.parentElement;
    if (box) {
      for (const e of box.querySelectorAll('*')) {
        if (priceEl.contains(e) || e.contains(priceEl)) continue;
        const t = txt(e);
        if (/^[\d\s  ]+\s*(сум|so.m)?$/i.test(t)) {
          const n = num(t);
          if (n && n > price && (oldPrice === null || n < oldPrice)) oldPrice = n;
        }
      }
    }
  }

  // Цена «с картой Uzum» видна только после входа в аккаунт. Ищем подпись «с картой»
  // вне карточек похожих товаров и берём число рядом с ней.
  let cardPrice = null;
  if (price) {
    const labels = [...document.querySelectorAll('span,div,p,b,strong')].filter(e =>
      e.children.length <= 2 && /с картой|karta bilan|kartasi bilan/i.test(e.textContent || '') &&
      (e.textContent || '').length < 60 && !e.closest('[data-test-id^="product-card"],[data-test-id="block__offer"],[data-test-id="list__products"]'));
    for (const lab of labels) {
      let box = lab;
      for (let i = 0; i < 3 && box && cardPrice === null; i++, box = box.parentElement) {
        const m = txt(box).match(/(\d[\d\s\u00a0\u202f]{3,})\s*(?:сум|so.m)?\s*(?:с картой|karta)/i);
        if (m) { const n = num(m[1]); if (n && n < price && n > price * 0.3) cardPrice = n; }
      }
      if (cardPrice !== null) break;
    }
  }

  // Вошедшему в аккаунт сайт показывает крупно цену С КАРТОЙ Uzum, а обычную — строкой
  // «Без карты Uzum 36 620 сум» (по-узбекски «Uzum kartasiz …»). Тогда крупное число — цена с картой.
  // Скрытые варианты цены (класс …hidden) и карточки похожих товаров пропускаем.
  if (price) {
    for (const e of document.querySelectorAll('span,div,p')) {
      if (e.children.length > 2) continue;
      const t = (e.textContent || '').replace(/\s+/g, ' ');
      if (t.length > 60 || !/без карты|kartasiz/i.test(t)) continue;
      if (e.closest('[class*="hidden"],[data-test-id^="product-card"],[data-test-id="block__offer"],[data-test-id="list__products"]')) continue;
      const m = t.match(/(?:без карты|kartasiz)\D{0,20}(\d[\d\s\u00a0\u202f]*)/i);
      const n = m ? num(m[1]) : null;
      if (n && n > price && n < price * 3) {
        cardPrice = price;
        price = n;
        if (oldPrice && oldPrice <= price) oldPrice = null;
      }
      break;
    }
  }

  let image = '';
  const photos = q('block__product-photos');
  if (photos) {
    const img = photos.querySelector('img.active') || photos.querySelector('img');
    if (img) image = img.currentSrc || img.getAttribute('src') || '';
  }
  const ogImage = meta('og:image');

  const banners = qa('text__product-banner').map(txt);
  let stock = null;
  const amountEl = document.querySelector('[availableamount]');
  if (amountEl && /^\d+$/.test(amountEl.getAttribute('availableamount') || '')) {
    stock = parseInt(amountEl.getAttribute('availableamount'), 10);
  } else {
    for (const b of banners) {
      const m = b.match(/(?:Можно купить|Остал[оа]сь|Sotuvda|Xarid qilish mumkin)\D{0,12}(\d+)/i);
      if (m) { stock = parseInt(m[1], 10); break; }
    }
  }

  const cartWrap = q('button__add-to-cart');
  const cartBtn = cartWrap ? (cartWrap.querySelector('button') || cartWrap) : null;
  const canBuy = !!cartBtn && !cartBtn.disabled;

  const zone = txt(q('block__main-info')) + ' ' + txt(nameEl ? nameEl.parentElement : null) + ' ' +
    txt(priceEl ? (priceEl.closest('.price') || priceEl.parentElement).parentElement : null);
  const soldOutText = /нет в наличии|закончился|распродан|sotuvda yo.q|tugadi/i.test(zone);

  const bodyText = txt(document.body).slice(0, 4000);
  const notFound = !nameEl && /не найден|не существует|topilmadi|mavjud emas/i.test(bodyText);
  const blocked = !nameEl && /captcha|вы не робот|access denied|доступ ограничен/i.test(bodyText);

  return JSON.stringify({
    href: location.href,
    ready: document.readyState,
    name: txt(nameEl),
    price: price, oldPrice: oldPrice, cardPrice: cardPrice, image: image, ogImage: ogImage,
    seller: txt(q('text__shop-title')),
    variant: [...new Set(qa('text__selected-sku-value').map(txt).filter(Boolean))].join(', '),
    stock: stock, canBuy: canBuy, soldOutText: soldOutText,
    ogTitle: meta('og:title'),
    retailerId: meta('product:retailer_item_id'),
    notFound: notFound, blocked: blocked
  });
})()
