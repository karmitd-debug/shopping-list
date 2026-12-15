# רשימת הקניות המשפחתית שלנו

ממשק בעברית המיועד להתקנה ממסך הבית באייפון ובאנדרואיד. הספרייה המשותפת דורשת Worker ומסד D1 של Cloudflare. כשהכתובת ב־`config.js` ריקה, ניתן לפתוח תצוגת ניסיון מקומית.

## GitHub Pages

ב־Settings → Pages בוחרים Deploy from a branch, ענף main ותיקיית ‎/‎ (root).
האתר זמין ב־https://karmitd-debug.github.io/shopping-list/ לאחר הפרסום.

## חיבור סנכרון

1. התחברו ל־Cloudflare, צרו מסד באמצעות `npx wrangler d1 create family-shopping-list` והעתיקו את מזהה המסד ל־`wrangler.toml`.
2. הריצו `npx wrangler d1 execute family-shopping-list --remote --file schema.sql`, ואז `npx wrangler deploy`.
3. הגדירו ב־`config.js` את כתובת ה־HTTPS של ה־Worker והעלו את השינוי לריפוזיטורי. השאירו את `APP_ORIGIN` תואם למקור של האתר.
4. פתחו את הקישור, צרו רשימה כמנהלת והשתמשו בכפתור ״הזמנת המשפחה״. החיבור לרשימה נשמר בדפדפן או באפליקציה המותקנת במכשיר, לכן התקינו ממסך הבית לפני פתיחת הרשימה כשאפשר. קישור ההזמנה נותן הרשאות חברות בלבד. הרשאות הניהול קשורות למכשיר ולדפדפן שבו נפתחה הרשימה.

בסיום הקנייה נוצרת הרשימה הבאה. ״לא נמצא״ מעביר מוצר מסוים לרשימה הבאה. ״דילוג השבוע״ מסיר מוצר קבוע מהרשימה הנוכחית והוא חוזר ברשימה הבאה.

## תזכורת ביום חמישי ב־9:00

צרו זוג מפתחות ייעודי באמצעות הפקודה הבאה, במחשב מהימן:
```
node --input-type=module -e "import {generateKeyPairSync} from 'node:crypto'; const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}); const pub=pair.publicKey.export({format:'jwk'}); console.log('Public:',Buffer.concat([Buffer.from([4]),Buffer.from(pub.x,'base64url'),Buffer.from(pub.y,'base64url')]).toString('base64url')); console.log('Private:',JSON.stringify(pair.privateKey.export({format:'jwk'})));"
```
הגדירו את המפתח הציבורי כ־`pushPublicKey` ב־`config.js` וכ־`PUSH_PUBLIC_KEY` ב־Cloudflare. הגדירו את המפתח הפרטי כסוד `PUSH_PRIVATE_JWK` ב־Cloudflare ואת כתובת הדוא"ל ליצירת קשר כ־`PUSH_CONTACT` בפורמט `mailto:address@example.com`. את המפתח הפרטי שומרים רק ב־Cloudflare. אחרי פרסום השינוי, כל בן משפחה מפעיל את התזכורת במכשיר שלו בלחיצה על ״הפעלת תזכורת״. באייפון נדרשת פתיחה ממסך הבית.
