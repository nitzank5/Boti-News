# Boti News — אתר חדשות אישי

פיד חדשות לגלילה בעברית (RTL), לטלפון ולמחשב. 4 נושאים + "הכל": חדשות, כלכלה, AI וטק, רכב.
אפיון: מסמך "אפיון מערכת: אפליקציית חדשות אישית (Boti News)".

- **Stack:** Cloudflare Pages + Functions (Vite, React, TypeScript, Tailwind), D1 בשם `boti-news` (binding `DB`), ו-Worker נפרד `boti-news-fetcher` עם cron כל 15 דקות.
- **בלי:** התחברות, התראות, סיכומי AI.
- **מצב כהה:** לפי הגדרת המכשיר.

## מבנה

| תיקייה | מה יש בה |
|---|---|
| `src/` | הממשק (React) |
| `functions/api/` | `GET /api/feed?topic=all\|news\|economy\|tech\|cars&cursor=…`, `GET /api/cluster/:id` |
| `workers/fetcher/` | ה-Worker: משיכה, פענוח ושמירה. מריץ את `pipeline.ts` כל 15 דקות |
| `shared/` | פענוח RSS/Atom, ניקוי טקסט, נירמול URL, טיפוסים |
| `migrations/` | סכמת D1 (`0001`) ורשימת המקורות (`0002`) |

## מקורות

כתובות הפידים נמצאות בטבלה `sources` ב-D1, לא בקוד. `refresh_min`: 15 לחדשות, 60 לשאר.

| id | מקור | טאב | שפה |
|---|---|---|---|
| `ynet-main` | ynet ראשי (StoryRss2) | חדשות | he |
| `walla-israel` | וואלה חדשות בארץ | חדשות | he |
| `maariv-news` | מעריב חדשות | חדשות | he |
| `globes-main` | גלובס שוק ההון והשקעות (iID=585) | כלכלה | he |
| `ynet-economy` | ynet כלכלה (StoryRss6) | כלכלה | he |
| `ynet-cars` | ynet רכב (StoryRss550) | רכב | he |
| `walla-cars` | וואלה רכב | רכב | he |
| `globes-cars` | גלובס רכב ותחבורה (iID=3220) | רכב | he |
| `verge-ai` | The Verge AI (Atom) | AI וטק | en |
| `techcrunch-ai` | TechCrunch AI | AI וטק | en |

**מוזרויות ידועות**
- וואלה: ה-enclosure הוא וידאו (m3u8), ולכן אין תמונה. הכרטיס מציג את שם המקור במקום.
- גלובס: ישויות HTML מקודדות פעמיים (`&amp;#8226;`), ובכתובת יש `#utm_source=RSS`. שניהם מטופלים.
- מעריב: הכתובת `/Rss/RssChadashot` מפנה ל-`/rss/rsschadashot`, והטבלה שומרת את הכתובת הסופית.
- גלובס: הפיד הראשי (`iID=2`) כולל גם חדשות כלליות (ביטחון, פוליטיקה), ולכן הטאב משתמש בפיד שוק ההון (`iID=585`). אפשרויות נוספות שנבדקו: `9917` (בארץ, מעורב), `1225` (שוקי עולם), `607` (נדל"ן).
- TechCrunch: אין תמונה בפיד (מתוכנן ל-v2 מ-`og:image`).

**לשנות מקור:** `UPDATE sources SET feed_url = '…' WHERE id = '…'` (בקונסולת D1). להשבית: `enabled = 0`.

## הצינור (כל 15 דקות)

1. בוחר מקורות שהגיע זמנם (`now - last_try_at >= refresh_min`, עם דקת סבולת).
2. `fetch` במקביל, עם `If-None-Match` / `If-Modified-Since`, timeout של 10 שניות ו-User-Agent קבוע.
3. מפענח RSS 2.0 / Atom, מנקה HTML, חותך תקציר ל-600 תווים, מחלץ תמונה (`enclosure` / `media:content` / `img`).
4. מזהה כתבה = hash של URL מנורמל (בלי `utm_*` ו-fragment). כתבה קיימת לא נכנסת שוב.
5. כל כתבה חדשה נפתחת כקבוצה בגודל 1. כתבות באנגלית מסומנות `tr_status = 'pending'` לתרגום (שלב 4).
6. רישום ב-`fetch_log`. פעם ביום: מחיקת כתבות מעל 14 יום ויומן מעל 30 יום.

כשל של מקור: `fail_count` עולה ו-`last_error` נשמר. השאר ממשיכים כרגיל.

## הרצה מקומית

```bash
npm install
npx wrangler d1 migrations apply boti-news --local --persist-to .wrangler/state
cd workers/fetcher && npx wrangler dev --test-scheduled --persist-to ../../.wrangler/state
# בטרמינל אחר: curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"
npm run build && npx wrangler pages dev dist --persist-to .wrangler/state
```

בדיקות: `npm test`, `npm run typecheck`. `npm run build` מריץ את הבדיקות לפני הבנייה.

## פריסה

**D1:** `boti-news` (`f66fc152-4305-4501-adf5-d4d6ef33f5a5`). מיגרציות: `npm run db:migrate`.

**Pages (`boti-news`):** Workers & Pages → Create → Pages → Connect to Git → `Boti-News`.
- Build command: `npm run build`, output: `dist`, משתנה `NODE_VERSION` = `22`.
- Settings → Bindings → D1 database: `DB` → `boti-news`.

**Worker (`boti-news-fetcher`):** Settings → Build → Connect repository → `Boti-News`, root directory `workers/fetcher`, deploy command `npx wrangler deploy`.
- Secret (משלב 4): `ANTHROPIC_API_KEY` (Settings → Variables and Secrets, או `npx wrangler secret put ANTHROPIC_API_KEY`).

## שלבים

- [x] 1. שלד, D1 וטבלאות
- [x] 2. Worker: משיכה ופענוח
- [x] 3. מסך הפיד
- [ ] 4. תרגום (claude-haiku-5-5)
- [ ] 5. קיבוץ
- [ ] 6. דף סטטוס ותקרת עלות
