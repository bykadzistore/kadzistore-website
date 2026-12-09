# KADZI STORE — переключение фронтенда на Supabase Europe

Этот пакет **не содержит исходники сайта**. Он содержит безопасный скрипт, который меняет только идентификатор Supabase в уже существующих файлах репозитория `bykadzistore/kadzistore-website`.

Новый проект:
- Region: `eu-central-1` (Frankfurt)
- Project ref: `yyqryyhrxnscvtyfcoqt`

Старый проект `vpuaihznkswrpsqxgcvm` не удаляется и не отключается.

## Как применить

1. Откройте локальную копию репозитория `bykadzistore/kadzistore-website` на ветке `main`.
2. Распакуйте в корень репозитория `apply_eu_migration.py` и/или `apply_eu_migration.ps1`.
3. Запустите один из скриптов из корневой папки:
   - Python: `python apply_eu_migration.py`
   - PowerShell: `powershell -ExecutionPolicy Bypass -File .\apply_eu_migration.ps1`
4. Проверьте изменения:
   - `git diff --check`
   - `git diff --stat`
   - в изменённых файлах не должно оставаться `vpuaihznkswrpsqxgcvm`.
5. Закоммитьте изменённые файлы в `main`:
   `git add index.html vercel.json admin-app.js web-auth.js telegram-miniapp-source.html`
   `git commit -m "Switch KADZI Store to EU Supabase"`
   `git push origin main`
6. Проверьте, что Vercel создал production deployment со статусом `READY`, затем проверьте вход, магазин, каталог, лоты, профиль, админ-панель и API.

## Файлы, которые меняет скрипт

- `index.html`
- `vercel.json`
- `admin-app.js`
- `web-auth.js`
- `telegram-miniapp-source.html`

Скрипт делает только точную замену `vpuaihznkswrpsqxgcvm` → `yyqryyhrxnscvtyfcoqt`. Остальные строки и логика не изменяются. Скрипт можно запускать повторно: повторные запуски не портят уже изменённые файлы.

## Важно

Не удаляйте и не отключайте Seoul project, пока не завершена проверка production и отдельно не перенесены отсутствующие Storage-файлы и настройки Auth.
