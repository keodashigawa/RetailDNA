# Демо RetailDNA на GitHub Pages

Адрес: https://faerfrendly167-bit.github.io/RetailDNA/ (форк `faerfrendly167-bit/RetailDNA`; репозиторий `axananaxa/RetailDNA` не трогаем).

## Почему демо, а не «боевой» сайт
GitHub Pages отдаёт только статические файлы — FastAPI там не запускается, а публичного backend нет.
Поэтому сборка для Pages собирается с `VITE_DEMO=1`: все запросы `/api/*` обрабатывает генератор
синтетических данных прямо в браузере (`frontend/src/demo/`). Дизайн, страницы, фильтры, оптимизатор,
P10–P90, R1 / Replay и экспорт CSV работают так же, но на выдуманных точках (`T0001…`), товарах (`P01…`)
и агентах («Агент А»…). На каждой странице — плашка «Демо-версия на синтетических данных», в шапке —
«Демо-данные» вместо статуса API. Метрики модели в демо — иллюстрация интерфейса, не результаты обучения.

В обычной сборке (`npm run build`, FastAPI на :8000) демо-код не попадает в бандл и ничего не меняется.

## Что публикуется
Только `frontend/dist` (JS, CSS, HTML, шрифты, favicon). Workflow `.github/workflows/pages-demo.yml`
останавливается, если в `dist` есть посторонние файлы, похожие на идентификаторы кейса (`O1234`, `S12`) или нет демо-слоя.
`xcelerate-metrix-case/`, `artifacts/`, `submission/` в сборку не читаются.

## Маршрутизация
- `VITE_BASE=/RetailDNA/` → все ссылки на файлы с префиксом репозитория;
- `BrowserRouter basename` берётся из `import.meta.env.BASE_URL` (в обычной сборке — пусто);
- прямые ссылки (`/RetailDNA/outlets/T0001`) открываются через `404.html` — копию `index.html`.

## Запуск
```bash
git remote add fork https://github.com/faerfrendly167-bit/RetailDNA.git     # один раз
git push fork feature/pages-demo:pages-demo                                   # workflow стартует на push в pages-demo
gh api -X PUT repos/faerfrendly167-bit/RetailDNA/pages -f build_type=workflow # источник Pages: GitHub Actions
gh api -X PUT repos/faerfrendly167-bit/RetailDNA/environments/github-pages \
  -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/faerfrendly167-bit/RetailDNA/environments/github-pages/deployment-branch-policies -f name=pages-demo
```
Важно: сейчас Pages форка настроен в режиме «из ветки main, корень». В этом режиме при сборке опубликовались бы
все файлы ветки, включая `xcelerate-metrix-case/data/*.csv`. Переключение на GitHub Actions это исключает.

## Локальная проверка (как на Pages)
```bash
cd frontend && VITE_DEMO=1 VITE_BASE=/RetailDNA/ npx vite build --outDir /tmp/rdna/RetailDNA --emptyOutDir \
  && cp /tmp/rdna/RetailDNA/index.html /tmp/rdna/RetailDNA/404.html && cd ..
python3 scripts/pages_preview.py /tmp/rdna &                                 # http://127.0.0.1:4180/RetailDNA/
cd qa && PAGES_URL=http://127.0.0.1:4180/RetailDNA node pages_demo.mjs        # 26 проверок
```
