# פרט לדרך – תמונת האתר (Frontend בלבד).
# מסד הנתונים, ההתחברות ופונקציות השרת רצים ב-Supabase ולא בתמונה הזו.
#
# בנייה:   docker compose --env-file .env.production up --build -d
# הערכים VITE_* ציבוריים מטבעם (הם מגיעים לדפדפן). אין כאן ואין צריך כאן מפתח service_role.

# ---- שלב 1: בניית הקבצים הסטטיים ----
FROM node:24.17.0-alpine3.24 AS build
WORKDIR /app

COPY package.json package-lock.json ./
# --ignore-scripts: לא מריצים סקריפטי התקנה של חבילות (גם לא את הורדת כלי ה-Supabase, שאינו נחוץ לבנייה)
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src

ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_VAPID_PUBLIC_KEY=""
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY \
    VITE_VAPID_PUBLIC_KEY=$VITE_VAPID_PUBLIC_KEY

RUN test -n "$VITE_SUPABASE_URL" && test -n "$VITE_SUPABASE_ANON_KEY" \
    || (echo "חסרים VITE_SUPABASE_URL או VITE_SUPABASE_ANON_KEY – ראו .env.example" && exit 1)
RUN npm run build

# ---- שלב 2: שרת קבצים קטן, רץ כמשתמש רגיל (לא root) על פורט 8080 ----
FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
