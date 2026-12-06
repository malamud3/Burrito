# ארכיטקטורת המערכת

> **סטטוס:** תיאור המימוש הנוכחי. מקור אמת למסכים הפעילים הוא `APP_ROUTES`.

## מטרת המערכת

Burrito היא אפליקציית React להדגמת זרימת למידה ולתיעוד פעולות המשתתפים. הממשק מציג בוחן מקדים, אחד משני מסלולי למידה (קלאסי או רנאטו סאיג), בוחן העברה ולוח חוקר. ה־client מתקשר עם שרת Express דרך `/api`; אימות, סשנים ולוגים נשמרים בצד השרת וב־PostgreSQL. תצורת ההפעלה הנוכחית מיועדת לפיתוח מקומי בלבד.

## מבט כללי

```mermaid
flowchart TD
    Entry["src/index.jsx"] --> App["App"] --> Boundary["AppErrorBoundary"] --> Providers["AppProviders"]
    Providers --> Theme["AppThemeProvider / MUI"] --> Browser["BrowserRouter"]
    Browser --> Contexts["Notification · Log · Session · Phase"]
    Contexts --> Router["AppRouter"]
    Router --> Header["AppHeader"]
    Router --> Timeout["LearningTimeoutController"]
    Router --> Routes["Routes"] --> Guard["PhaseRoute + routeGuards"] --> Screens["מסכים פעילים"]
    Screens --> Hooks["Hooks"]
    Screens --> Contexts
    Hooks --> Contexts
    Hooks --> Services["Services"] --> Core["Core"]
    Contexts --> Core
    Contexts --> API["src/services/apiClient.js"]
    API --> Proxy["Vite /api proxy"]
    Proxy --> Server["server/ Express API"]
    Server --> Auth["Session + authorization"]
    Server --> Repository["server/db/repository.js"]
    Repository --> DB[("PostgreSQL")]
    Server --> Legacy["Researcher-only local import"]
```

נקודת הכניסה היא [`src/index.jsx`](../src/index.jsx). היא יוצרת את React root, טוענת את גיליון הסגנונות הגלובלי ומרנדרת את [`src/app/App.jsx`](../src/app/App.jsx). `App` מחבר בין גבול השגיאות, ספקי האפליקציה והראוטר.

### מפת התמצאות בקוד

| אם רוצים להבין… | כדאי להתחיל ב… |
|---|---|
| אילו מסכים זמינים ובאילו כתובות | [`src/app/routeConfig.js`](../src/app/routeConfig.js), [`src/core/constants/routes.js`](../src/core/constants/routes.js) |
| למה כתובת מסוימת מנותבת למסך אחר | [`src/app/PhaseRoute.jsx`](../src/app/PhaseRoute.jsx), [`src/app/routeGuards.js`](../src/app/routeGuards.js) |
| איך סשן משתתף מעודכן ונשמר | [`src/context/SessionContext.jsx`](../src/context/SessionContext.jsx), [`src/core/session/sessionState.js`](../src/core/session/sessionState.js), [`src/services/SessionStorage.js`](../src/services/SessionStorage.js) |
| איך אירועים נרשמים ומיוצאים | [`src/context/LogContext.jsx`](../src/context/LogContext.jsx), [`src/hooks/useLogger.js`](../src/hooks/useLogger.js), [`src/services/ExportService.js`](../src/services/ExportService.js) |
| איך משותפים שלבי הלמידה בין המסלולים | [`src/core/constants/functionStudy.js`](../src/core/constants/functionStudy.js), [`src/components/study/`](../src/components/study/) |
| איך נראית הזרימה מקצה לקצה | [`tests/flow.test.jsx`](../tests/flow.test.jsx), [`README.md`](../README.md) |

## שכבות ואחריות

| שכבה | מיקום | אחריות |
|---|---|---|
| אתחול והרכבה | `src/index.jsx`, `src/app/` | יצירת האפליקציה, הגדרת React Router, מיפוי כתובות למסכים, guards, והפעלת בקרת מגבלת זמן. |
| ממשק | `src/components/` | מסכים, תצוגות ורכיבים לשימוש חוזר. `components/screens/` מחבר בין מצב האפליקציה לתצוגות התחום; תיקיות כמו `assessment/`, `study/`, `classic/` ו־`transfer/` מכילות רכיבי ממשק ממוקדים. |
| תיאום פעולות | `src/hooks/` | ממשקי שימוש חוזרים לפעולות כגון ניווט, רישום לוגים, טיימרים, רמזים וייצוא. |
| מצב אפליקציה | `src/context/` | ספקי מצב עבור סשן, שלב נוכחי, לוגים והודעות. ה־contexts מחברים את רכיבי React ללוגיקת התחום ולשמירה. |
| API client | `src/services/apiClient.js` | בקשות JSON ל־API, cookies של אותו מקור והצגת שגיאות API באופן מפורש. |
| שרת ו־API | `server/` | אימות תלמידים וחוקרים, הרשאות, סשנים, אירועים, ייבוא נתונים ישנים והפעלה של migrations. |
| התמדה | `server/db/` | Pool של PostgreSQL, סכמת נתונים, migrations ושאילתות repository. |
| מודל ונתוני תחום | `src/core/` | טיפוסים, קבועים, תוכן ומבני מצב. כאן נמצאים נתונים וכללים טהורים שאינם תלויים ב־React או בגישה לדפדפן. |
| לוגיקה ושירותים | `src/services/` | חישובים וכללי שימוש־מקרה לצד אינטגרציות כגון אחסון, הקצאה וייצוא. זהו המיקום הנוכחי ללוגיקה עסקית; אין שכבת `Logic` נפרדת. |
| עיצוב | `src/styles/`, `src/theme/` | CSS גלובלי אחראי לפריסת הממשק; ערכת MUI מגדירה כיוון RTL, צבעים וטיפוגרפיה ותואמת לעיצוב הקיים. |

### כיווני תלות

- `App` מרכיב providers וראוטר; הוא אינו אמור להכיל לוגיקה של מסך ספציפי.
- `components/screens/` מחבר את התנהגות השלב ל־contexts ול־hooks; רכיבים בתוך תיקיות התחום מיועדים להרכבה ושימוש חוזר.
- `hooks/` מרכזים פעולות React חוזרות, אך חישובי תחום נשארים בשירותים או ב־`core/` כדי שיהיה אפשר לבדוק אותם בנפרד מהממשק.
- `core/` מחזיק קבועים ומודל מצב; הוא לא אמור להיות תלוי ברכיבי תצוגה.
- ה־client אינו מקבל גישה ישירה למסד הנתונים; הרשאות ואימות נבדקים ב־API.
- שינוי בנתיב פעיל צריך להירשם ב־`routeConfig.js`; `screenRegistry.js` הוא ייצוא תאימות בלבד.

## זרימת האפליקציה והניווט

המקור המרכזי להגדרת המסכים הפעילים הוא [`src/app/routeConfig.js`](../src/app/routeConfig.js). [`src/app/AppRouter.jsx`](../src/app/AppRouter.jsx) יוצר מהם את ה־React routes ומטפל בכתובת הבית ובכתובות לא מוכרות. מפת השלב־לכתובת נמצאת ב־[`src/core/constants/routes.js`](../src/core/constants/routes.js). `screenRegistry.js` נשאר כייצוא תאימות שמפנה ל־registry הזה, ולא כמקום נוסף להגדרת routes.

הזרימה הפעילה כרגע היא:

1. **כניסה** (`/login`) — נוצר סשן משתתף או חוקר.
2. **בוחן מקדים** (`/pre-test`) — הטיוטה וכלי השרטוט נשמרים. בהגשה נרשם אירוע `pre_assessment_submit` ונפתח מסך הסיום (`/pre-test/complete`); טיימר הלמידה אינו מתחיל.
3. **לוח חוקר** (`/researcher`) — צפייה בלוגים, סיכומים וניקוד ידני, וכן ייצוא נתונים.

מסלולי הלמידה הקלאסי ורנאטו, בוחן ההעברה ומסך `/complete` נשארו בקוד; הם אינם המשך של זרימת הבוחן המקדים הפעילה כרגע.

`PhaseProvider` מסנכרן בין הכתובת לבין השלב הנוכחי ומספק פעולות ניווט; הכתובת היא מקור האמת לשלב ואין כתיבה של השלב ל־localStorage. `usePhaseNavigation` מרכז מעברים שמייצרים אירועי לוג. `LearningTimeoutController` נשאר עבור מסלולי הלמידה שבקוד; הוא אינו מופעל בזרימת הבוחן הפעילה.

### מחזור חיים של נתונים ואירועים

| פעולה | עדכון מצב/ניווט | אירועים עיקריים |
|---|---|---|
| פתיחת בוחן מקדים | `PreAssessmentScreen` עורך את טיוטת הכתיבה ואת הגרף בסשן | `pre_assessment_start`, `edit` |
| הגשת בוחן מקדים | שמירת חותמת הגשה, טיוטה ונתוני השרטוט; ניווט ל־`/pre-test/complete` | `pre_assessment_submit` |
| עבודה במסלול רנאטו | שמירת תיבות כתיבה מרובות וגרף בסשן | `edit`, `phase_change`, פעולות כלי לפי הצורך |
| סיום או timeout | קביעת `learningEndedAt` וניווט לבוחן ההעברה | `activity_complete` או `time_limit_reached`, ואז `learning_complete` |
| הגשת בוחן העברה | שמירת תשובות והתקדמות למסך הסיום | `transfer_assessment_start`, `edit`, `transfer_submit` |
| ניקוד/ייצוא חוקר | נתוני ניקוד מתווספים להיסטוריית האירועים; הייצוא נגזר מהלוגים | `assessment_score` |

אירוע לוג כולל מזהה, חותמת זמן, סוג פעולה, payload בשדה `data` ו־`skill` אופציונלי. `useLogger` מוסיף את מזהה המשתתף, הסשן והמסלול; לכן מומלץ להשתמש בו ברכיבי מסך במקום לקרוא ל־`addLog` ישירות, למעט תהליכים מערכתיים שמנהלים לוג במפורש.

### נתיבים וכללי גישה

| שלב | נתיב או תבנית | מסך |
|---|---|---|
| כניסה ובוחן מקדים | `/login`, `/pre-test`, `/pre-test/complete` | `LoginScreen`, `PreAssessmentScreen`, `PreAssessmentCompletionScreen` |
| מסלול קלאסי — לפי סדר הלמידה | `/activities/classic` → `/activities/classic/extrema` → `/activities/classic/asymptotes` → `/activities/classic/intercepts` → `/activities/classic/graph` | `ClassicScreen` ותתי־המסכים שלו |
| מסלול רנאטו — מסך חקירה אחד | `/renato/domain` (וגם נתיבי התאימות הישנים) | `RenatoScreen`: פונקציה, סביבת כתיבה וכלי שרטוט |
| בוחן העברה וסיום | `/transfer-test`, `/complete` | `TransferAssessmentScreen`, `CompletionScreen` |
| חוקר | `/researcher` | `ResearcherDashboard` |

`/renato` הוא נתיב תאימות שמפנה אל `/renato/domain`; הוא אינו שלב נוסף. גרסת הבחינה החלופית מוגדרת ב־`FIRST_EXAM_ONLY_ROUTES` תחת `/first-exam`, `/first-exam/test` ו־`/first-exam/complete`; גם היא כוללת טיוטה חופשית וכלי שרטוט ומסתיימת אחרי ההגשה.

ה־guards בודקים את קיום הסשן, מצב החוקר, התחלת/סיום הלמידה, מגבלת הזמן, המסלול שהוקצה והגשת בוחן ההעברה. לדוגמה, פתיחה ישירה של בוחן ההעברה אינה עוקפת את הזרימה: לפני למידה המשתתף יופנה לבוחן המקדים, במהלך למידה למסלול שלו, וכניסה ישירה לאחר סיום תנותב לכניסה. המעבר מתוך הזרימה מסומן ב־React Router state.

בעת שינוי כתובת של משתתף `PhaseProvider` מעדכן את השלב ומוסיף אירוע `phase_change`; ניווט חוקר אינו נרשם כאירוע משתתף. `usePhaseNavigation` הוא שער הניווט של רכיבי הממשק; סיום הלמידה מתועד לפני המעבר לבוחן ההעברה.

## מצב, לוגים ושמירה

`SessionContext` משתמש ב־`sessionReducer` שב־[`src/core/session/sessionState.js`](../src/core/session/sessionState.js) כדי לעדכן סשן באופן מרוכז: פרטי משתתף, המסלול, תשובות, סביבת הכתיבה (`renatoWork.workspace`), מצב הגרף, נתוני הבוחנים וזמני התחלה וסיום. סביבת הכתיבה במסכי רנאטו והבחינה מתחילה בתיבת „טיוטה” אחת ושומרת לכל תיבה את הטקסט והגודל, וכן את התיבה שנבחרה. עדכוני הסשן נשלחים ל־`PUT /api/session` ונשמרים בטבלת `participant_sessions`. ה־API קובע מחדש את קוד המשתתף, מזהה הסשן ומצבו הפעיל מתוך ה־session המאומת, ולא סומך על הערכים שה־client שולח. `SessionStorage` נשאר לצורך קריאת נתונים מגרסאות קודמות בעת ייבוא בלבד.

`LogContext` מחזיק אירועים בזיכרון ומסנכרן אותם עם `POST /api/logs`; בטעינה הוא קורא אירועים דרך `GET /api/logs`. אירועים נשמרים בטבלת `event_logs`, ותלמיד יכול לכתוב ולקרוא רק את האירועים של הסשן שלו. חוקר יכול לקרוא את הלוגים ולשמור אירועי ניקוד בלבד. `useLogger` מצרף לאירועים את פרטי הסשן הנוכחי. שירותי האנליטיקה, הניקוד והייצוא צורכים את הלוגים; [`src/services/ExportService.js`](../src/services/ExportService.js) מייצר קובצי JSON ו־CSV.

האימות משתמש בקוד תלמיד מתוך `STUDENT_ACCESS_CODES` ובשם משתמש/סיסמה של חוקר; הסיסמה נשמרת כתוצאת bcrypt בלבד. מזהה ההתחברות נשמר ב־cookie מסוג HttpOnly, וה־API בודק תפקיד והרשאה בכל נתיב מוגן. קודי הגישה ו־`SESSION_SECRET` מוגדרים בסביבה ואינם נשמרים במאגר. ההגדרה המקומית מאזינה רק ל־loopback; אין כאן פריסת production, גיבויים או ניהול מחקר מלא.

### מפת מצב ואחסון

| מידע | בעלים בזמן ריצה | התמדה | שימוש עיקרי |
|---|---|---|---|
| סשן נוכחי ותשובות | `SessionContext` + `sessionReducer` | PostgreSQL: `participant_sessions.state` | שחזור עבודה, מסלול, תשובות וזמני למידה. |
| יומן אירועים | `LogContext` | PostgreSQL: `event_logs` | תיעוד פעולות, ניתוח, ניקוד וייצוא. |
| שלב נוכחי | `PhaseContext` | כתובת React Router | התאמת המסך לנתיב; אין עותק מתמיד בדפדפן. |
| נתונים ישנים | `SessionStorage` ו־`ctAdapt.logs` | localStorage עד לייבוא | ייבוא מפורש וחד־פעמי של נתונים קיימים בידי חוקר מאומת. |
| שדות הקצאה ישנים | אירועי לוג היסטוריים | בתוך `event_logs.data` לאחר ייבוא | תאימות לנתונים ישנים בלבד; אין הקצאה פעילה במערכת הנוכחית. |

עדכוני React נשמרים בשרת לאחר debounce קצר; שגיאות שמירה מוצגות כהודעה ולא נשמרות כמצב הצלחה מדומה. הלוגים נכתבים כבקשות API נפרדות. בלוח החוקר ניתן לייבא נתונים מקומיים: השרת מקבל את הפעולה רק מחוקר מאומת, משתמש במזהה ייבוא ייחודי כדי להפוך retry לבטוח, ומשאיר את עותק המקור בדפדפן.

### תחומי אחריות של הספקים

| Provider | אחריות |
|---|---|
| `NotificationProvider` | הודעות זמניות למשתמש. |
| `SessionProvider` | שחזור זהות דרך `/api/auth/me`, סשן המשתתף ופעולות ה־reducer. |
| `LogProvider` | רשימת אירועים בזיכרון, קריאה וכתיבה ל־API. |
| `PhaseProvider` | שלב נוכחי, היסטוריה וניווט שמסונכרנים עם React Router. |

### שרת ו־API

| נתיב | הרשאה | אחריות |
|---|---|---|
| `POST /api/auth/login` | ציבורי, מוגבל בקצב | אימות קוד תלמיד או סיסמת חוקר ויצירת cookie. |
| `GET /api/auth/me`, `POST /api/auth/logout` | session מאומת | שחזור זהות ויציאה. |
| `GET/PUT /api/session` | תלמיד | טעינה ושמירת הסשן של המשתתף המחובר בלבד. |
| `GET/POST /api/logs` | תלמיד/חוקר | קריאת אירועים; תלמידים כותבים לסשן שלהם, חוקרים כותבים ניקוד בלבד. |
| `POST /api/researcher/import-local` | חוקר | ייבוא idempotent של סשן ולוגים מקומיים ישנים. |

הגדרת schema נשמרת ב־`server/db/migrations/`; ה־server מפעיל migrations לפני פתיחת ה־API. `server/db/repository.js` מרכז את שאילתות הנתונים, ו־`server/app.js` מקבל repository ותצורה בהזרקה כדי לאפשר בדיקת API ללא מסד נתונים אמיתי.

### שירותים מרכזיים

| שירות | אחריות |
|---|---|
| `LogAnalyticsService` | חישוב סיכומי סשן, משכי שלבים ומעורבות בכלים מתוך אירועי הלוג. |
| `AssessmentScoringService` | ניהול רשומות ניקוד ידני לבוחנים. |
| `ExportService` | המרת לוגים וסיכומים ל־JSON/CSV והורדתם בדפדפן. |
| `DifficultyDetectionService` | זיהוי קושי לפי כללים ומדדי התקדמות; נמצא בקוד, אך אינו חלק מנתיבי הלמידה הפעילים המוגדרים כרגע. |

### דוגמה לחלוקת אחריות: ניקוד בוחנים

| אחריות | מיקום | למה היא שייכת שם |
|---|---|---|
| עוגני ניקוד, קריטריונים, גרסת המחוון וציון מקסימלי | [`src/core/constants/assessmentRubric.js`](../src/core/constants/assessmentRubric.js) | נתוני תצורה יציבים, ללא חישובי ניקוד או תופעות לוואי. |
| נרמול ציון, חישוב סכום והרכבת רשומות ניקוד מתוך אירועים | [`src/services/AssessmentScoringService.js`](../src/services/AssessmentScoringService.js) | לוגיקה עסקית טהורה שאפשר לבדוק בלי לרנדר UI. |
| בחירת בוחן, עריכת טיוטת ציונים ושמירת אירוע הניקוד | `src/components/researcher/AssessmentScoringPanel.jsx` | אינטראקציה ותצוגה; ה־UI משתמש במחוון ובשירות ואינו בעל מקור האמת של החישוב. |

לכן אין צורך להוסיף עוד שכבת `Logic` עבור המחוון. אם תחום ההערכה יתרחב משמעותית, עדיף לקבץ אותו לפי feature (למשל `assessment/model`, `assessment/logic`, `assessment/ui`) במקום ליצור תיקיית `Logic` כללית לכל האפליקציה. כדאי לבצע ארגון כזה רק כשיש מספיק מודולים בתחום כדי שהקיבוץ יפשט את הניווט.

## מסכים פעילים ורכיבים ותיקים

המסכים המוגדרים ב־`APP_ROUTES` הם המסכים הפעילים של הזרימה הנוכחית. קבצים כגון `AnalogScreen`, `DifficultyScreen`, `ProblemScreen`, `ReturnScreen`, `SolvingScreen`, `EffortScreen` ו־`TransferScreen` עדיין קיימים בקוד, אך אינם רשומים כרגע כנתיבים פעילים. גם ערכי `Phase` וקיצורי ניווט מסוימים נשארו עבור הזרימה האדפטיבית הישנה; אין להסיק מעצם קיומם שהם חלק מהמסלול הנוכחי.

`src/components/screens/FunctionStudyStep.jsx` הוא קובץ facade שמייצא מחדש רכיבי לימוד מתוך `src/components/study/`. כך מסכי קלאסי ורנאטו יכולים להשתמש באותו רכיב שלב בלי לשכפל את מימוש התצוגה.

## הרחבת הזרימה

להוספת שלב פעיל:

1. להגדיר את ערך השלב ב־`src/core/types/enums.js` ואת הכתובת ב־`src/core/constants/routes.js`.
2. לרשום את המסך פעם אחת ב־`src/app/routeConfig.js` ולעדכן את רצף המעבר ב־`src/core/constants/phases.js`.
3. להוסיף כללי גישה או הפניה ב־`src/app/routeGuards.js` רק אם השלב דורש אותם.
4. אם נדרש מידע חדש בסשן, לעדכן את המצב ההתחלתי, הנרמול וה־reducer ב־`src/core/session/sessionState.js`, ולחשוף פעולת עדכון דרך `SessionContext`.
5. לתעד פעולות חדשות דרך `useLogger`; אם הן צריכות להופיע באנליטיקה או בייצוא, לעדכן גם את השירות הרלוונטי.
6. להוסיף בדיקת שירות/ניתוב או בדיקת זרימה תחת `tests/` לפי סוג השינוי.

עיקרון מנחה: הגדרות של תוכן לימודי שייכות ל־`core/constants`, לוגיקה עסקית לשירותים או ל־`core`, state משותף ל־contexts, וממשק לרכיבי התחום. אין להוסיף route פעיל רק מפני שקיים ערך `Phase` או קובץ מסך.

## בדיקות

| קובץ | כיסוי עיקרי |
|---|---|
| [`tests/routing.test.js`](../tests/routing.test.js) | מיפוי שלבים לכתובות וסדר המעברים. |
| [`tests/session-state.test.js`](../tests/session-state.test.js) | מצב התחלתי, נרמול ושינויי מצב של סשן. |
| [`tests/study-allocation.test.js`](../tests/study-allocation.test.js) | בחירת מסלול, הקצאה ומניעת כפילויות. |
| [`tests/services.test.js`](../tests/services.test.js) | שירותי תחום, אנליטיקה וחישובים. |
| [`tests/flow.test.jsx`](../tests/flow.test.jsx) | תרחישי משתמש מלאים ב־React Testing Library. |
| [`server/app.test.js`](../server/app.test.js) | אימות API, הפרדת הרשאות, שיוך נתונים ו־idempotency של ייבוא. |

ההרצה וה־build מוגדרים ב־[`package.json`](../package.json); סביבת Vitest נמצאת ב־[`vitest.config.js`](../vitest.config.js).
