# AETHER // ПУСТОТА — Telegram Mini App

Интерактивный экзистенциальный 3D-симулятор для Telegram Mini Apps на базе **React + Vite + Three.js + GLSL Shaders + UnrealBloomPass + Web Audio API**.

## Особенности сборки
- **0 ₽ на инфраструктуру:** 3D-графика, шейдеры преломления, 2400 HDR-частиц и бинауральный звук (тета-ритм 4 Гц) генерируются на устройстве пользователя.
- **6 слоев погружения:** от разрушения иллюзии материи до квантовой синхронизации двух реальных людей в реальном времени через `startapp`.
- **Защита от случайного закрытия:** встроен вызов `disableVerticalSwipes()` из Telegram WebApp SDK.

## Быстрый старт локально
```bash
npm install
npm run dev
```

## Настройка бота для 6-го уровня
Откройте файл `src/config.js` и впишите `username` вашего бота из `@BotFather` (без символа `@`).

## Деплой через GitHub + Cloudflare Pages
1. Загрузите содержимое папки `aether-void-tma` в репозиторий GitHub.
2. В Cloudflare Dashboard откройте **Workers & Pages -> Create -> Pages -> Connect to Git**.
3. Укажите команду сборки `npm run build` и папку результата `dist`.
4. Полученную ссылку `https://....pages.dev` привяжите в `@BotFather` командой `/newapp`.
