# TiresShop — устройство и функционал сайта

Полное описание: каркас проекта, все e-commerce функции, интеграции, админка и нюансы, от которых зависит работоспособность.
Составлено по коду ветки `main` (последний коммит — Redsys для карт в EU, PR #172) на 23.12.2026.

> Журнал изменений — `docs/ARCHIVE.md`. Краткое описание и чек-лист запуска — `README.md`.
> Если этот документ и код расходятся — прав код. В разделе 16 перечислены места, где README уже устарел.

---

## Содержание

1. [Коротко о проекте](#1-коротко-о-проекте)
2. [Стек](#2-стек)
3. [Структура папок (скелет)](#3-структура-папок-скелет)
4. [Рынки, языки и маршрутизация](#4-рынки-языки-и-маршрутизация)
5. [Карта страниц](#5-карта-страниц)
6. [Каталог товаров](#6-каталог-товаров)
7. [Цены, скидки и акции](#7-цены-скидки-и-акции)
8. [Корзина](#8-корзина)
9. [Оформление заказа](#9-оформление-заказа)
10. [Оплата: все провайдеры](#10-оплата-все-провайдеры)
11. [Жизнь заказа после оплаты: доставка, трекинг, инвойсы](#11-жизнь-заказа-после-оплаты)
12. [Аккаунты покупателей и «Гараж»](#12-аккаунты-покупателей-и-гараж)
13. [Коммуникации: письма, Telegram, чат, форма](#13-коммуникации)
14. [Админка](#14-админка)
15. [SEO, фиды, отзывы, аналитика, юридическое](#15-seo-фиды-отзывы-аналитика-юридическое)
16. [База данных](#16-база-данных)
17. [Переменные окружения](#17-переменные-окружения)
18. [Безопасность](#18-безопасность)
19. [Нюансы работоспособности и известные риски](#19-нюансы-работоспособности-и-известные-риски)
20. [Скрипты и служебные файлы](#20-скрипты-и-служебные-файлы)

---

## 1. Коротко о проекте

**TiresShop** (`https://tiresshop.net`) — интернет-магазин шин, дисков и тормозных систем для двух рынков на одной кодовой базе:

| Рынок | URL | Валюта | Языки | Особенности |
| --- | --- | --- | --- | --- |
| США | `/us/...` | USD | `en`, `es` (es-419) | UTQG у шин, 30 дней на возврат, доставка по 48 штатам |
| Европа | `/eu/...` | EUR (с НДС) | `en`, `de`, `fr`, `it`, `es`, `nl` | EU-этикетка шин (EPREL), 14 дней на отказ, доставка в 27 стран ЕС |

У каждого рынка свои цены (offer), ассортимент, политики, способы оплаты, товарные фиды и корзина.

Реквизиты компании — единственный источник `lib/company.ts`. Цифры доставки, возврата и гарантии — единственный источник `lib/policies.ts` (их читают страницы, JSON-LD и фиды).

---

## 2. Стек

| Слой | Технология |
| --- | --- |
| Фреймворк | Next.js 16.4 (App Router, `proxy.ts` вместо middleware), React 19, TypeScript 5.7 |
| Пакетный менеджер | pnpm (есть патч `patches/next@16.4.0.patch`) |
| Стили | Tailwind CSS v4, shadcn/ui, `@base-ui/react`, иконки `lucide-react` |
| Анимации | GSAP (`@gsap/react`) — колесо в hero, CTA |
| БД | Neon Postgres через `pg` Pool + Drizzle ORM (`lib/db`) |
| Авторизация покупателей | Better Auth (email+пароль с капчей, Google, Apple, Facebook) |
| Авторизация админа | Отдельно: общий пароль `ADMIN_PASSWORD` + подписанная cookie |
| Файлы | Vercel Blob (фото товаров), проксируется через `/images/blob/*` |
| Почта | nodemailer (SMTP, Zoho), чтение входящих — IMAP |
| PDF | `pdf-lib` + `@pdf-lib/fontkit` (инвойсы, шрифты Noto Sans) |
| Клиентские данные | SWR |
| Аналитика | `@vercel/analytics`, GA4 через Consent Mode v2 |
| Хостинг | Vercel, cron в `vercel.json` |

---

## 3. Структура папок (скелет)

```
app/
  [market]/[lang]/          ← витрина (все публичные страницы)
    layout.tsx              ← шапка, футер, провайдеры (i18n, корзина, гараж, тема), чат, cookies
    page.tsx                ← главная
    [category]/             ← tires | wheels | brakes — каталог с фильтрами
    product/[slug]/         ← карточка товара
    tire-catalog/           ← справочник моделей шин (без цен, из reference-data.json)
    commercial/             ← коммерческий/грузовой раздел
    cart/  checkout/  order/[number]/
    account/  track/  track/[code]/
    policies/[policy]/  faq/  contact/  about/  reviews/
  [market]/globals.css
  admin/                    ← админка (отдельный layout, вход по паролю)
  api/                      ← route handlers (оплаты, вебхуки, чат, поиск, cron, фиды Stamped)
  feeds/[file]/             ← товарные фиды Google Merchant Center
  sitemap.ts, sitemap-index.xml/, products/sitemap.ts, robots.ts
components/
  account/ admin/ captcha/ cart/ catalog/ chat/ checkout/ contact/
  garage/ home/ i18n/ layout/ legal/ product/ reviews/ search/ track/ ui/
lib/
  actions/      ← server actions (checkout, admin, auth, contact, garage, manual-transfers, google-ads)
  catalog/      ← типы, чтение из БД, локализация, справочник моделей, авто/подбор
  db/           ← schema.ts, подключение, обработка квоты Neon
  payments/     ← по файлу на каждого провайдера + confirm.ts + settings
  i18n/         ← конфиг языков, словари, extras, форматирование
  legal/        ← тексты политик по рынкам и языкам
  shipping/     ← статусы доставки, трек-номера, события
  feeds/        ← генерация фидов Google
  invoices/     ← PDF-инвойсы
  email*.ts, telegram*.ts, chat.ts, quickbooks.ts, google-ads.ts, stamped*.ts, seo.ts, structured-data.ts
proxy.ts        ← гео/языковые редиректы
next.config.mjs ← security-заголовки, rewrite Blob
vercel.json     ← cron
scripts/        ← наполнение и чистка каталога, тесты
docs/           ← ARCHIVE.md, этот файл
```

---

## 4. Рынки, языки и маршрутизация

**Файлы:** `proxy.ts`, `lib/markets.ts`, `lib/i18n/config.ts`, `lib/seo.ts`.

### Как посетитель попадает в магазин

`proxy.ts` перенаправляет **только неполные адреса** (`/`, `/tires`, `/eu`, `/us/de` и т.п.):

1. **Рынок:** cookie `ts_market` (явный выбор) → страна из `x-vercel-ip-country` (США и территории → `/us`; ЕС-27 и прочая Европа → `/eu`) → иначе `/us`.
2. **Язык:** cookie `ts_lang` → `Accept-Language` → `en`. Если языка нет на этом рынке (`/us/de`) — подставляется доступный.
3. Cookie `ts_geo` обновляется на каждом запросе — по ней показывается плашка «вы, похоже, из другого региона» (`components/layout/geo-banner.tsx`).

**Полные адреса (`/us/en/...`) никогда не перенаправляются** — Googlebot ходит из США и должен видеть все магазины.

Короткие адреса политик (`/us/en/returns`, `/refund-policy`, `/imprint` и т.д.) — 308-редирект на `/policies/<slug>`.

Matcher proxy исключает `api`, `admin`, `feeds`, `_next`, `images`, `robots.txt`, `sitemap.xml`, `.well-known` и любые файлы с точкой.

### Переводы

- Строки интерфейса: `lib/i18n/dictionaries/{en,es-419,es,de,fr,it,nl}.ts` — ключи совпадают, TypeScript не даст пропустить строку. Доп. строки — `lib/i18n/extras.ts`, `commercial.ts`, `reviews.ts`, `tire-reference.ts`.
- Товары: поле `translations` в записи товара, fallback — английский (`lib/catalog/localize.ts`).
- Политики: `lib/legal/us.ts`, `us-es.ts`, `eu.ts`, `eu-{de,fr,it,es,nl}.ts`, `eu-customs.ts`. **Факты менять во всех файлах рынка одновременно.**

### SEO по языкам

Каждая страница — canonical на свой язык и полный набор hreflang (`en-US`, `es-US`, `en`, `de`, `fr`, `it`, `es`, `nl`, `x-default`). `<html lang>` ставится по рынку и языку.

---

## 5. Карта страниц

### Витрина `/[market]/[lang]/...`

| Путь | Что делает |
| --- | --- |
| `/` | Главная: hero с анимированным колесом, подбор по размеру шины (`size-finder`), расшифровка маркировки (`sidewall-decoder`), плитки категорий, бренды авто, карусели товаров, отзывы, клуб участников, баннер Black Friday |
| `/tires`, `/wheels`, `/brakes` | Каталог с фильтрами (бренд, размер, цена и др.), сортировка, мобильные фильтры в шторке. Шины группируются по модели (24 группы на страницу) |
| `/product/[slug]` | Карточка: галерея, цена, наличие, EU-этикетка / UTQG, EPREL, совместимость с авто из гаража, тормозная применяемость, варианты размеров, отзывы Stamped, промо клуба |
| `/tire-catalog`, `/tire-catalog/[slug]` | Справочник моделей шин (статичный JSON ~1,2 МБ), фильтры по брендам |
| `/commercial` | Коммерческий раздел |
| `/cart` | Корзина |
| `/checkout` | Оформление и выбор оплаты |
| `/order/[number]` | Подтверждение заказа, повторная оплата, SEPA-реквизиты, PayPal (noindex) |
| `/account` | Вход/регистрация, «Мои заказы», скачивание инвойса, гараж |
| `/track`, `/track/[code]` | Отслеживание по трек-номеру или номеру заказа (noindex) |
| `/policies/[policy]` | Политики рынка |
| `/faq`, `/contact`, `/about`, `/reviews` | Инфо-страницы, форма обратной связи, все отзывы |

Плавающий **чат** и **баннер cookies** — на всех страницах витрины.

### Админка `/admin/...`

`/admin` (сводка), `/orders`, `/shipments`, `/catalog` (+ `/new`, `/[id]`), `/payments`, `/transfers`, `/messages`, `/chat`, `/google-ads`. Подробно — раздел 14.

### Служебные

`/feeds/<файл>` — фиды GMC, `/sitemap.xml`, `/sitemap-index.xml`, `/products/sitemap.xml`, `/robots.txt`, `/api/stamped/*.csv` — выгрузки товаров для Stamped.

---

## 6. Каталог товаров

**Файлы:** `lib/catalog/types.ts`, `queries.ts`, `index.ts`, `localize.ts`, `vehicles.ts`, `tire-variants.ts`, `reference.ts`.

### Хранение

Таблица `products`: вся запись товара в `data` (jsonb), а `slug`, `category`, `stock`, `archived` продублированы в колонки для запросов. Архивные товары нигде не показываются (удаление = архивация).

### Модель товара

- Категории: `tires` | `wheels` | `brakes`.
- Общие поля: `name`, `brand`, `images[]`, описания, `highlights`, `specs`, `gtin`, `mpn`, `supplierSku`, `sample`, `translations`, `warranty` по рынкам.
- **`offers: { us?: Offer, eu?: Offer }`** — товар продаётся на рынке, только если есть offer этого рынка.
- `Offer`: `priceCents`, `compareAtCents` + `saleEndsAt` (только реальная распродажа с датой), `availability` (`in_stock` / `out_of_stock` / `preorder`), `availableFrom`.
- Шины: ширина/профиль/диаметр, индекс нагрузки и скорости, EU-этикетка (класс топлива, сцепление на мокром, шум, снег/лёд, `eprelId`), UTQG.

### Чтение

- Все чтения через `readDatabase()` (`lib/db/availability.ts`): если Neon вернул ошибку превышения квоты — страница показывает `CatalogUnavailable`, а не падает. Другие ошибки пробрасываются.
- `cache()` React дедуплицирует запросы в рамках одного рендера.
- Поиск: `GET /api/search?q=&market=&lang=` → модалка поиска (`components/search/search-modal.tsx`).

### Подбор по авто и размеру

- `size-finder` на главной, `fitment-bar` / `fitment-modal` в шапке, `product-fitment-badge` на карточке («подходит к вашему авто»).
- База авто — `lib/catalog/vehicles.ts`.
- Выбор сохраняется в cookie (`lib/garage-cookie.ts`), у вошедших — ещё и в таблице `saved_vehicles`.

### Наполнение

Через админку `/admin/catalog` или скрипты `scripts/catalog/*` (парсинг, EPREL, GTIN, загрузка фото в Blob, публикация). См. раздел 20.

---

## 7. Цены, скидки и акции

Итоговая цена считается **только на сервере** в `offerFor()` (`lib/catalog/index.ts`):

1. Если распродажа закончилась (`saleEndsAt` в прошлом) — возвращается обычная цена.
2. Затем применяется **Black Friday** (`lib/black-friday.ts`): `active: true`, **−10 %** на всё; старая цена становится зачёркнутой `compareAtCents`.

**Скидка клуба** (`lib/member-discount.ts`): **−7 %** от суммы товаров для вошедшего покупателя. Применяется в `placeOrder`, пишется в заметки заказа как `member_discount_7pct`. Гостям показывается «вы бы сэкономили X».

**Доставка:** `POLICIES[market].shipping.rateCents` — сейчас **0** на обоих рынках.

**Формула заказа:** `total = max(0, subtotal − memberDiscount) + shipping`.

---

## 8. Корзина

**Файлы:** `components/cart/cart-provider.tsx`, `cart-sheet.tsx`, `cart-view.tsx`, `app/api/cart/sync/route.ts`.

- Корзина хранит только `{ slug, quantity }` в `localStorage` — отдельно для каждого рынка (`ts-cart-us-v1`, `ts-cart-eu-v1`), общая для всех языков рынка.
- Название, фото, цена и наличие подтягиваются с сервера через `POST /api/cart/sync` (до 24 slug, `no-store`) — поэтому корзина всегда показывает актуальную цену и язык.
- Цена в корзине — только для отображения. **Финальная цена и проверки — в `placeOrder`.**

---

## 9. Оформление заказа

**Файлы:** `app/[market]/[lang]/checkout/page.tsx`, `components/checkout/*`, `lib/actions/checkout.ts` (`placeOrder`).

### Что проверяет сервер

- Рынок/язык валидны, галочка согласия с условиями (`accepted === true`).
- Email (regex), телефон, имя, фамилия, адрес, индекс, город обязательны; длины обрезаются.
- Страна доставки — только из `MARKETS[market].shipsTo`.
- Одинаковые slug сливаются; количество — целое ≥ 1, **≤ 8 на позицию, ≤ 24 на заказ**.
- Каждый товар перечитывается из БД, нужен offer рынка, не `out_of_stock`. Цена берётся из БД, не из браузера.
- Выбранный способ оплаты должен быть включён для рынка (таблица `payment_method_settings`) и иметь ключи в окружении.

### Что происходит

1. Создаётся заказ `orders` (статус `pending`) и позиции `order_items`. Номер: `TS-US-XXXXXX` / `TS-EU-XXXXXX` (6 символов без похожих букв/цифр).
2. В зависимости от оплаты:
   - **карта/хостинговая страница** → создаётся сессия провайдера, покупатель уходит по `forwardUrl`;
   - **ручной перевод (ACH / Zelle / Wire)** → создаётся заявка `manual_transfer_requests`, реквизиты по умолчанию отправляются автоматически (письмо + PDF-инвойс);
   - **ссылка на оплату** → в US — QuickBooks-инвойс со ссылкой или Telegram-оператор (`paymentLinkChannel()`), в EU — Telegram-оператор;
   - **SEPA / PayPal** → покупатель остаётся на странице заказа.
3. Параллельно: письмо покупателю «заказ оформлен», письмо в ящик магазина, уведомление в Telegram (бот №1).
4. Возврат `{ ok, orderNumber, forwardUrl? }` → редирект на провайдера или на `/order/[number]`.

### Напоминание о неоплаченном заказе

Cron `/api/cron/pending-order-followup` каждые 15 минут: заказы `pending`, старше 1 часа, созданные после `2026-11-24 12:00 UTC`, без `followup_sent_at` → одно письмо-напоминание. Заказ атомарно «захватывается» перед отправкой — без дублей.

---

## 10. Оплата: все провайдеры

**Файлы:** `lib/payments/*.ts`, `app/api/payments/*`, `components/checkout/payment-method-selector.tsx`.

### Включение

Каждый способ включается/выключается в `/admin/payments` (таблица `payment_method_settings`, по рынкам). Способ реально появляется у покупателя, только если **включён в админке И заданы его переменные окружения** (`getPaymentProviderEnvStatus()`).

| Провайдер | US | EU | Тип | Подтверждение оплаты |
| --- | :-: | :-: | --- | --- |
| Authorize.net | ✓ | ✓ | Карта: Accept.js форма / hosted redirect | Вебхук с подписью `X-ANET-Signature` (SHA-512) + проверка суммы, return-страница |
| Redsys | — | ✓ | Карта (Испания), редирект | `notify` с проверкой подписи `Ds_Signature`, сверка суммы/валюты с попыткой |
| N-Genius | — | ✓ | Карта, hosted | Вебхук с секретом + `verify` при возврате. **Способ по умолчанию в EU**, если провайдер не передан |
| CSS Capital | — | ✓ | Карта, нужен телефон E.164 и IP | Опрос статуса на return |
| Square | ✓ | — | Payment Link | Вебхук с HMAC-подписью |
| Zen | ✓ | — | Hosted form | Вебхук `/api/webhooks/zen` с подписью |
| Shopify | ✓ | ✓ | Checkout в Shopify | Вебхук с HMAC |
| PayPal | ✓ | ✓ | JS-кнопки, create/capture | Capture + вебхук с проверкой подписи PayPal |
| SEPA | — | ✓ | Банковский перевод | Покупатель жмёт «я оплатил» → уведомление; **оплату подтверждает админ** |
| ACH / Zelle / Wire | ✓ | ✓ | Ручные реквизиты | Админ отмечает оплату в `/admin/transfers` |
| Ссылка на оплату | ✓ | ✓ | QuickBooks-инвойс или ссылка от оператора в Telegram | Вебхук QuickBooks (подпись) или админ/оператор |
| Stripe | — | — | Код и вебхук есть, но **в выборе способов на checkout его нет** | Вебхук с подписью Stripe |

### Единая точка подтверждения

`confirmOrderPayment()` (`lib/payments/confirm.ts`) — **все** провайдеры и админка переводят заказ в `paid` только через неё:

- идемпотентна: повторный вебхук не шлёт повторных уведомлений;
- `requirePending: true` для неподписанных источников — только `pending → paid`;
- после перехода: Telegram «оплачено», письмо об оплате, отправка заказа в Stamped (запрос отзыва).

### Нюансы

- Суммы провайдерам передаются из `orders.total_cents`, а не из браузера.
- Возвратные URL (`/return`, `/redirect`) **не считаются доказательством оплаты** — статус меняют только подписанные вебхуки, серверная сверка с API провайдера или админ.
- Для каждого провайдера свои вспомогательные таблицы: `redsys_payments`, `csscapital_payments`.

---

## 11. Жизнь заказа после оплаты

### Статусы заказа

`pending` → `paid` → `processing` → `shipped` → `delivered`, а также `cancelled`, `refunded` (`lib/shipping/tracking.ts`). Меняются в `/admin/orders`.

### Доставка и трекинг

- Перевозчики: своя служба **TiresShop Courier** + партнёры (EU: DHL, DPD; US: UPS, FedEx).
- Трек-номер создаётся при статусе «Отправлен» или первом событии доставки: EU — `JD` + 18 цифр, US — `1Z` + 16 символов.
- **16 статусов доставки** (`SHIPMENT_STATUSES`), в админке по-русски, покупателю — на языке заказа. `handed_to_partner` подставляет имя перевозчика.
- События — таблица `shipment_events` (статус, место, комментарий, перевозчик).
- Письмо покупателю на первую отправку и на каждый новый статус (если стоит галочка).
- Страница отслеживания — всегда наша: `/<market>/<lang>/track/<код>`.

### Инвойсы

- PDF генерируется на лету (`lib/invoices/pdf.ts`, шрифты Noto Sans — подключены в `outputFileTracingIncludes`).
- Покупатель скачивает в аккаунте: `GET /api/account/orders/[orderNumber]/invoice` (только свои заказы).
- Прикладывается к письму при ручных переводах.
- QuickBooks: OAuth-подключение из админки, создание инвойса со ссылкой оплаты, вебхук об оплате (`quickbooks_connection`, `quickbooks_invoices`).

---

## 12. Аккаунты покупателей и «Гараж»

**Файлы:** `lib/auth.ts`, `lib/auth-client.ts`, `lib/actions/auth.ts`, `components/account/*`, `app/api/auth/[...all]`.

- Better Auth: **email + пароль** (регистрация через `signUpWithCaptcha` — серверная SVG-капча `lib/captcha.ts`) и соц. вход **Google / Apple / Facebook**. Кнопка провайдера активна, только если заданы оба его ключа.
- `databaseHooks` — при регистрации нового пользователя уведомление в Telegram и на почту (с регионом).
- Аккаунт даёт: скидку клуба 7 %, «Мои заказы» (по `userId`, текущий рынок), скачивание инвойсов, сохранённый гараж.
- **Гараж** (`saved_vehicles`): авто или голые размеры шин; один активный на рынок. Действия — `lib/actions/garage.ts` (все проверяют `userId` из сессии).

Покупательский вход и админка **не связаны**.

---

## 13. Коммуникации

### Письма (`lib/email.ts`, `lib/email-templates.ts`, `lib/email-copy.json`)

Шаблонные письма на языке заказа: заказ оформлен, оплачен, статус доставки, напоминание о неоплате, реквизиты/ссылка на оплату, ответ на обращение, новое сообщение в чате. Копия ключевых событий — в ящик магазина. **Без SMTP письма молча пропускаются** (админка об этом предупреждает). Входящие Zoho читаются по IMAP для админки.

### Telegram — три бота

| Бот | Переменные | Назначение |
| --- | --- | --- |
| №1 уведомления | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Новый покупатель, новый заказ, оплата, SEPA «я оплатил», форма контактов |
| №2 чат | `TELEGRAM_CHAT_BOT_TOKEN`, `TELEGRAM_CHAT_BOT_CHAT_ID` | Двусторонний онлайн-чат: сообщения посетителей приходят в Telegram, ответы уходят на сайт |
| №3 ссылки оплаты | `TELEGRAM_PAYMENT_BOT_TOKEN`, `TELEGRAM_PAYMENT_WEBHOOK_SECRET` | Оператор получает заявку и присылает ссылку на оплату, бот пишет её покупателю |

Вебхуки: `/api/telegram/webhook` (чат; проверки секретного заголовка нет) и `/api/telegram/payment-link/webhook` (проверяет `TELEGRAM_PAYMENT_WEBHOOK_SECRET`). Проверка ботов — кнопки в админке.

### Онлайн-чат

`components/chat/chat-widget.tsx` + `/api/chat`. Посетитель опознаётся только по httpOnly-cookie `ts_chat`. Сообщения — `chat_conversations`, `chat_messages`. Админ отвечает в `/admin/chat` (опрос каждые 4–5 с) или из Telegram.

### Форма обратной связи

`/contact` → `sendContactMessage` (капча) → таблица `contact_messages` + письмо + Telegram. В админке статусы «новое / отвечено / архив» и ответ письмом.

---

## 14. Админка

Вход: `/admin`, пароль `ADMIN_PASSWORD`. Сессия — подписанная HMAC httpOnly-cookie `ts_admin` на **8 часов** (`SameSite=None; Secure`, чтобы работала в iframe превью). Каждое server action начинается с `requireAdmin()`.

| Раздел | Возможности |
| --- | --- |
| Сводка | Счётчики, проверка почты и ботов Telegram |
| Заказы | Поиск, фильтры, данные покупателя, смена статуса (подтверждение оплаты через `confirmOrderPayment`), повторное письмо, добавление события доставки, история |
| Доставка | Только заказы с трек-номером |
| Каталог | Создание/редактирование товара, загрузка фото в Blob (`/api/admin/upload`), цены и наличие по рынкам, распродажа только с датой окончания, архив, JSON-блок параметров |
| Оплаты | Тумблеры способов оплаты по рынкам + статус ключей окружения |
| Переводы | Настройки ручных переводов, банковские реквизиты (ACH/Zelle/Wire, по рынку и валюте), очередь заявок, отправка реквизитов/ссылки, отметка оплаты, история |
| Письма | Обращения из формы, ответы |
| Чат | Диалоги, непрочитанные, ответы |
| Google Ads | OAuth-подключение, настройки аккаунта и Merchant Center (`google_ads_config`) |

---

## 15. SEO, фиды, отзывы, аналитика, юридическое

### SEO

- `lib/seo.ts` — canonical + hreflang; `lib/structured-data.ts` — schema.org `Product` с ценой, наличием, доставкой, возвратом; `components/legal/organization-jsonld.tsx` — Organization.
- Sitemap: общий, индекс и отдельный по товарам. `robots.ts`.
- Демо-товары (`sample: true`) — noindex, не в фидах.

### Товарные фиды Google (`lib/feeds/*`, `app/feeds/[file]/route.ts`)

- По фиду на язык рынка: `google-us-en.xml`, `google-eu-de.xml` и т.д. Для US есть партии: `-master`, `-cumulative-<N>`, `-top500`, `-batch<B>-<N>` (без пересечений между партиями).
- Форматы `.xml` / `.txt` / `.html`.
- Категории Google: шины `6093`, диски `6090`, тормоза `2977`.
- GTIN/MPN не выдумываются, нет кода → `identifier_exists=no`.
- Исключаются: демо, без фото, предзаказ без даты, EU-шина без этикетки, неверный GTIN (`feedExclusion()`).
- `maxDuration = 60` — генерация большого фида может быть долгой.

### Отзывы — Stamped.io

- Рейтинги и отзывы (`lib/stamped-*.ts`), виджеты на карточках и `/reviews`.
- Оплаченный заказ отправляется в Stamped для запроса отзыва.
- Вебхук `/api/webhooks/stamped` с HMAC-подписью; CSV-выгрузки товаров `/api/stamped/*.csv`.

### Cookies и аналитика

`components/legal/consent-defaults.tsx` выставляет Consent Mode v2 (по умолчанию всё `denied`, для EU + `ads_data_redaction`) и **только после этого** загружает GA4 (`NEXT_PUBLIC_GA_ID`). Новые теги подключать только через этот компонент. В US — кнопка «Do Not Sell or Share» и учёт GPC.

### Юридическое

- **US:** shipping, returns (30 дн.), warranty (Magnuson-Moss), payments, terms, privacy (CCPA/CPRA), privacy-choices.
- **EU:** shipping (DDP, с НДС), returns (14 дн., Annex I(A) 2011/83/EU), withdrawal-form (Annex I(B)), warranty (2 года, 2019/771), payments, terms, privacy (GDPR, представитель по ст. 27), cookies, legal-notice, customs.
- Ссылку на ODR ЕС не ставить — платформа закрыта 20.07.2025.

### Заголовки безопасности (`next.config.mjs`)

`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `HSTS`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy` (камера, микрофон, геолокация выключены). CSP пока нет.

---

## 16. База данных

Neon Postgres, схема — `lib/db/schema.ts`, подключение — `lib/db/index.ts` (один Pool, `max: 5`, `sslmode` принудительно `verify-full`).

| Таблица | Назначение |
| --- | --- |
| `user`, `session`, `account`, `verification` | Better Auth |
| `products` | Каталог (jsonb `data`) |
| `orders`, `order_items` | Заказы и позиции (цены в центах) |
| `shipment_events` | История доставки |
| `saved_vehicles` | Гараж покупателя |
| `contact_messages` | Обращения из формы |
| `chat_conversations`, `chat_messages` | Онлайн-чат |
| `payment_method_settings` | Тумблеры способов оплаты (одна строка) |
| `manual_transfer_settings`, `manual_transfer_requisites`, `manual_transfer_requests` | Ручные переводы |
| `redsys_payments`, `csscapital_payments` | Попытки оплат провайдеров |
| `quickbooks_connection`, `quickbooks_invoices` | QuickBooks |
| `google_ads_config` | Google Ads / Merchant Center |

Схема применяется скриптом `scripts/db-schema.mjs`; часть провайдерских таблиц (например Redsys) создаётся кодом при первом использовании (`create table if not exists`).

---

## 17. Переменные окружения

Значения не хранятся в репозитории — только в Vercel → Settings → Environment Variables.

| Группа | Переменные |
| --- | --- |
| Сайт | `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GA_ID` |
| БД / файлы | `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN` |
| Авторизация | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID/SECRET`, `APPLE_CLIENT_ID/SECRET`, `APPLE_APP_BUNDLE_IDENTIFIER`, `FACEBOOK_CLIENT_ID/SECRET` |
| Админка / cron | `ADMIN_PASSWORD`, `CRON_SECRET` |
| Почта | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `ZOHO_SMTP_PASSWORD`, `IMAP_HOST`, `IMAP_PORT` |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_CHAT_BOT_TOKEN`, `TELEGRAM_CHAT_BOT_CHAT_ID`, `TELEGRAM_PAYMENT_BOT_TOKEN`, `TELEGRAM_PAYMENT_WEBHOOK_SECRET` |
| Authorize.net | `AUTHORIZENET_API_LOGIN_ID`, `AUTHORIZENET_TRANSACTION_KEY`, `AUTHORIZENET_SIGNATURE_KEY`, `AUTHORIZENET_ENV`, `NEXT_PUBLIC_AUTHORIZENET_CLIENT_KEY` |
| Redsys | `REDSYS_MERCHANT_CODE`, `REDSYS_TERMINAL`, `REDSYS_SIGNING_KEY`, `REDSYS_ENV` |
| N-Genius | `NGENIUS_API_KEY`, `NGENIUS_API_URL`, `NGENIUS_OUTLET_REF`, `NGENIUS_WEBHOOK_SECRET` |
| CSS Capital | `CSSCAPITAL_API_KEY` |
| Square | `SQUARE_ACCESS_TOKEN`, `SQUARE_API_URL`, `SQUARE_LOCATION_ID`, `SQUARE_WEBHOOK_SIGNATURE_KEY` |
| Zen | `ZEN_API_TOKEN`, `ZEN_API_URL`, `ZEN_DBA_ID`, `ZEN_TERMINAL_ID`, `ZEN_THREEDS`, `ZEN_WEBHOOK_SIGNATURE` |
| Shopify | `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_ADMIN_ACCESS_TOKEN`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`, `SHOPIFY_SHARED_SECRET` |
| PayPal | `NEXT_PUBLIC_PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV`, `PAYPAL_WEBHOOK_ID` |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` |
| QuickBooks | `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_ENV`, `QUICKBOOKS_WEBHOOK_VERIFIER` |
| Google Ads | `GOOGLE_ADS_CUSTOMER_ID`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_REFRESH_TOKEN`, `GOOGLE_MERCHANT_CENTER_ID` |
| Stamped | `STAMPED_API_KEY_PRIVATE`, `STAMPED_PUBLIC_KEY`, `STAMPED_STORE_HASH`, `STAMPED_WEBHOOK_SECRET`, `NEXT_PUBLIC_STAMPED_API_KEY`, `NEXT_PUBLIC_STAMPED_STORE_HASH` |

> `NEXT_PUBLIC_*` попадают в браузер — туда кладутся только публичные ключи.

---

## 18. Безопасность

- **Цены и количества** — только с сервера; лимиты 8/24; страна доставки из белого списка рынка.
- **Оплата** — только через подписанные вебхуки / серверную сверку / админа; идемпотентный `confirmOrderPayment`; сверка суммы и валюты у Authorize.net и Redsys.
- **Админка** — сравнение пароля за постоянное время, HMAC-подписанная cookie с истечением, `requireAdmin()` в каждом действии.
- **Покупатель** — заказы, инвойсы и гараж фильтруются по `userId` из сессии; страница заказа и трекинг маскируют email (`maskEmail`).
- **Чат** — посетитель опознаётся только httpOnly-cookie.
- **Капча** на регистрации и форме контактов.
- **Cron** — `Authorization: Bearer CRON_SECRET`.
- Ошибки БД не показывают SQL пользователю.

---

## 19. Нюансы работоспособности и известные риски

### Обязательно для работы

1. **`DATABASE_URL`** — без него падает любая страница с каталогом. При исчерпании квоты Neon витрина показывает «каталог недоступен», а **оформление заказа не работает**.
2. **`ADMIN_PASSWORD`** — без него админка выбрасывает ошибку.
3. **SMTP** — без него письма не уходят (заказ при этом создаётся).
4. **Способ оплаты = тумблер в админке + ключи в окружении.** Включили в админке, но нет ключей — у покупателя его не будет.
5. **Вебхуки провайдеров** должны быть прописаны в их кабинетах на продакшен-домен (`https://tiresshop.net/api/payments/<провайдер>/webhook`, Redsys — `/redsys/notify`, Zen — `/api/webhooks/zen`). Без них оплаченные заказы останутся `pending`.
6. **Telegram-вебхуки** регистрируются кнопками в админке после смены домена.
7. OAuth-редиректы (Google/Apple/Facebook, QuickBooks, Google Ads) привязаны к домену — при смене домена обновить в консолях провайдеров.

### Поведение, о котором легко забыть

- **Black Friday включён в коде** (`lib/black-friday.ts`, `active: true`) — −10 % на всё, пока флаг не выключить и не задеплоить. Выключение не через админку.
- Скидка клуба 7 % суммируется с Black Friday.
- **N-Genius — способ по умолчанию в EU**, если клиент не передал провайдера.
- **Stripe** есть в коде (checkout/webhook), но не выбирается на checkout и нет тумблера.
- Значения по умолчанию тумблеров оплаты в коде (`DEFAULT_PAYMENT_SETTINGS`) и в колонках БД различаются (например PayPal) — реальное состояние смотреть в `/admin/payments`.
- Cron-напоминание не трогает заказы старше 24.11.2026 (жёсткая дата в коде).
- Если `CRON_SECRET` не задан, cron доверяет заголовку `x-vercel-cron` / user-agent — **задайте `CRON_SECRET`**.
- Возвратные страницы провайдеров могут показать «ожидаем подтверждения», пока не пришёл вебхук — это нормально.
- Корзина в `localStorage` — при смене браузера/устройства не переносится; между рынками не общая.
- Фото товаров отдаются через rewrite `/images/blob/*` на конкретный Blob-store — при смене хранилища поправить `next.config.mjs`. `images.unoptimized: true` — Next не оптимизирует картинки.
- Справочник моделей (`reference-data.json`, ~1,2 МБ) и `opening-catalog.json` (~8,6 МБ) лежат в репозитории — следить за размером бандла.
- Вебхук чат-бота `/api/telegram/webhook` не проверяет `X-Telegram-Bot-Api-Secret-Token` — стоит добавить секрет, как у бота ссылок оплаты.
- Админ-cookie `SameSite=None` нужна для превью v0; на проде можно ужесточить.
- `proxy.ts` не трогает `/api`, `/admin`, `/feeds` — у них нет языкового префикса.
- `next dev` сам дописывает блок в `AGENTS.md` — это нормально.

### Расхождения README с кодом (README устарел)

- README: «вход только Google/Apple/Facebook» → в коде есть и email+пароль с капчей.
- README: «оплата не подключена» → подключено 10+ провайдеров.
- README: «GLS больше не упоминается» → в `lib/policies.ts` у EU в перевозчиках есть GLS.
- README про 7 демо-товаров → каталог давно наполнен скриптами.

---

## 20. Скрипты и служебные файлы

| Путь | Что это |
| --- | --- |
| `scripts/db-schema.mjs` | Создание/обновление таблиц |
| `scripts/catalog/*.py`, `*.mjs` | Сбор и чистка каталога: модели шин, EPREL-этикетки, GTIN/UPC, фото дисков и тормозов, применяемость, публикация, переоценка, загрузка/чистка Blob, тесты |
| `scripts/seed-commercial-catalog.mjs` | Наполнение коммерческого раздела |
| `scripts/test-*.mjs` | Проверки писем, фида Google, SEO-адресов |
| `scripts/generate-eu-mandate.py` | Генерация документа мандата EU |
| `.work/`, `tmp-assets/`, `bcv.html`, `ep.json` | Временные файлы разработки — **кандидаты на удаление из репозитория** |
| `agent/skills`, `.agents/skills` | Инструкции для AI-агентов (Neon) |
