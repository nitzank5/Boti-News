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
| `functions/api/` | `GET /api/feed?topic=all\|news\|economy\|tech\|cars&cursor=…`, `GET /api/cluster/:id`, `GET /api/status` |
| `workers/fetcher/` | ה-Worker: משיכה, פענוח ושמירה. מריץ את `pipeline.ts` כל 15 דקות |
| `shared/` | פענוח RSS/Atom, ניקוי טקסט, נירמול URL, טיפוסים |
| `migrations/` | סכמת D1 (`0001`), רשימת המקורות (`0002`), קיבוץ (`0003`) |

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
6. קיבוץ (`workers/fetcher/src/cluster.ts`), ראו למטה.
7. רישום ב-`fetch_log`. פעם ביום: מחיקת כתבות מעל 14 יום ויומן מעל 30 יום.

## קיבוץ (שלב 5)

קריאה אחת ל-`claude-haiku-5-5` לכל נושא שיש בו כתבות חדשות (עד 40 בקריאה), עם פלט JSON מובנה ו-effort נמוך.
המודל מקבל את הקבוצות הפתוחות מ-36 השעות האחרונות באותו נושא (כותרת מובילה + מקורות), ומחזיר לכל כתבה חדשה מזהה קבוצה קיימת או `new:<תווית>`.

**כללים בקוד (לא סומכים על המודל):**
- רק קבוצות שהוצעו למודל. מזהה שלא הוצע נדחה.
- אין שתי כתבות מאותו מקור באותה קבוצה.
- עד 8 כתבות בקבוצה.
- הכתבה המובילה = הראשונה שפורסמה. `last_seen` = הכתבה האחרונה, כך שקבוצה עולה בפיד כשמצטרפת אליה כתבה חדשה יותר.

**כשל:** כל כתבה נשארת לבד, ומנסים שוב בריצה הבאה, עד 3 פעמים (`cl_status = 'failed'`). בלי `ANTHROPIC_API_KEY` הקיבוץ לא רץ בכלל, והכתבות מוצגות לבד.

**יומן:** כל החלטה נשמרת ב-`cluster_log` (`join` / `new` / `rejected`, מה המודל ענה ולמה). לבדיקה:

```sql
SELECT l.decision, l.reason, i.title_orig FROM cluster_log l JOIN items i ON i.id = l.item_id ORDER BY l.id DESC LIMIT 50;
```

**תקרת עלות:** `DAILY_TOKEN_CAP` (3 מיליון טוקנים ביום UTC, ב-`pipeline.ts`). מעליה הקיבוץ מושהה עד מחר, והפיד ממשיך כרגיל.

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
- Secret (לקיבוץ ולתרגום): `ANTHROPIC_API_KEY` (Settings → Variables and Secrets, או `npx wrangler secret put ANTHROPIC_API_KEY`).

## דף סטטוס (שלב 6)

`/status` (קישור בתחתית הפיד). מתרענן כל דקה.

- **מערכת:** ריצה אחרונה של ה-Worker. צהוב אחרי 20 דקות בלי ריצה, אדום אחרי 35.
- **מקורות:** לכל מקור: עדכון מוצלח אחרון, כתבה אחרונה, כמות ב-24 שעות ושגיאה אחרונה. אדום אחרי 5 כשלונות ברצף. צהוב על כשל בודד, או כשאין הצלחה יותר מ-max(3×תדירות, 60) דקות.
- **עלות AI:** עלות היום (UTC), פס התקדמות מול התקרה היומית (3M טוקנים, `shared/ai.ts`) ו-7 ימים אחרונים. העלות היא הערכה לפי מחירון. החשבון המדויק ב-Claude Console.
- **קיבוץ:** מונים לפי `cl_status`, קבוצות ב-24 שעות, ו-60 ההחלטות האחרונות (צירופים ודחיות) עם הנימוק.

התקרה נאכפת ב-Worker: כשסך הטוקנים היום עובר אותה, הקיבוץ (והתרגום, כשיופעל) מדלגים עד חצות UTC.

## ניהול מקורות

- `/sources`: הפעלה וכיבוי של מקור, תדירות בדיקה, והוספת מקור חדש (קודם בודקים שהפיד נקרא, ואז מוסיפים). לכל מקור מוצגים כתבות ביום, אחוז הכתבות שמופיעות גם במקור אחר, ואחוז טורי הדעה, לפי 7 הימים האחרונים.
- **כיבוי מקור** מוחק את הכתבות שלו ומחשב מחדש את הקבוצות שהן היו בהן. הדלקה מחדש מושכת את הפיד מההתחלה בריצה הבאה.
- **הגנה:** Cloudflare Access (אפליקציה `boti-news-admin`, כניסה בקוד חד-פעמי למייל) על `/sources` ועל `/api/admin`. בנוסף, ה-Function בודקת את הטוקן של Access בעצמה (`functions/_lib/access.ts`), לפי `ACCESS_TEAM_DOMAIN` ו-`ACCESS_AUD` במשתני הסביבה של Pages. בלי המשתנים, הגישה נחסמת.
- **טורי דעה:** קריאת הקיבוץ מסמנת כל כתבה כ-`news` או `opinion` (`items.kind`). טורי דעה לא מצטרפים לקבוצות ולא מוצגים בפיד.
- דצמבר 2026: כובו מעריב (בערך חצי מטאב החדשות, ורובו כפול ל-ynet ולוואלה), גלובס רכב ווואלה רכב (כמעט בלי כתבות).

## אפליקציה (PWA)

- `public/manifest.webmanifest` + אייקונים ב-`public/icons` (PNG, כי אייפון לא מקבל SVG). קיצורי דרך לטאבים בלחיצה ארוכה על האייקון באנדרואיד.
- `public/sw.js`: הדפים והפיד: קודם מהרשת, ובלי חיבור מהעותק השמור (עם פס "אין חיבור"). קבצים סטטיים: מהמטמון. `/api/status` ותמונות מאתרים אחרים לא נשמרים.
- באייפון אין חלון התקנה אוטומטי, ולכן מוצג פעם אחת הסבר "שיתוף ← הוספה למסך הבית" (נסגר ב-×).
- שינוי ב-`sw.js` מתעדכן אצל המשתמש בפתיחה הבאה. כשמשנים את אופן השמירה, מעלים את גרסת המטמון (`-v1`).

## שלבים

- [x] 1. שלד, D1 וטבלאות
- [x] 2. Worker: משיכה ופענוח
- [x] 3. מסך הפיד
- [ ] 4. תרגום (claude-haiku-5-5)
- [x] 5. קיבוץ (פעיל ברגע שיש `ANTHROPIC_API_KEY`)
- [x] 6. דף סטטוס ותקרת עלות
