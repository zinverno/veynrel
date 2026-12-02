# Визуальный разбор R09.2

Три Deep Web-поиска Mobbin вернули по три экрана. Просмотрены изображения всех девяти результатов. Исходной композицией служат PNG 01–20 из комплекта владельца. Overview, кольцо, редактор инструкций, массовая обработка и проверка правил R09.1 задают существующую навигацию и оформление.

| Поиск | Наблюдение | Решение в Veynrel | За пределами экрана | Экран Mobbin |
|---|---|---|---|---|
| 1 | Документы перечислены строками, отдельная ячейка показывает статус проверки. | Статус маршрута рядом с результатом. | Таблица всего хранилища. | [Slite](https://mobbin.com/screens/5f15a3e4-4c8a-495f-8fa9-866243ef5ae4?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 1 | Название категории и её счётчик остаются видны при пустом списке. | Пустое назначение предлагает следующий шаг. | Управление категориями. | [Aboard](https://mobbin.com/screens/b8c857fd-763a-4746-ba40-0898c477271b?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 1 | Теги и имя документа находятся в разных колонках. | Теги правила показаны отдельно от пути. | Массовый выбор документов. | [Midday](https://mobbin.com/screens/975c0ea4-58a5-442e-bea9-cd42f360fd5d?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 2 | Предпросмотр документа слева, параметры справа. | Исходник остаётся виден при правке типа, проекта и названия. | Панель OCR. | [Mistral AI](https://mobbin.com/screens/d441963d-f9b9-442d-aa77-7c9ca5b7867e?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 2 | Модель вынесена в параметры, запуск имеет собственную кнопку. | Модель и действие отправки видны в согласии. | Галерея примеров. | [Cohere](https://mobbin.com/screens/d24cb920-89d1-41dd-976e-2847ad73bd33?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 2 | Состояние выполнения показано около выбранной операции. | На время запроса справа появляются статус и отмена. | Редактор цепочек. | [Relevance AI](https://mobbin.com/screens/df909eda-fe3d-4407-a17d-f50d1f9670ca?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 3 | У результата в поиске видны название, расположение и фрагмент. | Путь и цитата стоят вместе у флажка включения. | Глобальные фильтры. | [Slite](https://mobbin.com/screens/1593defe-aec1-49d2-abc2-37fc84dbd8ad?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 3 | Под названием источника показаны его метаданные и текстовый фрагмент. | Подписаны происхождение, строка и цитата фрагмента. | Чат над выдачей. | [Confluence](https://mobbin.com/screens/34873bd6-d5a4-4008-9f1d-e1a27ec831bf?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |
| 3 | Одна строка соответствует одному файлу, у неё есть текстовая подпись. | Отбор фрагмента относится к конкретной заметке. | Меню сортировки. | [Slack](https://mobbin.com/screens/e82e89ec-30f1-4e29-aba2-721d44354249?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) |

1. Knowledge management document organizer with suggested categories and editable metadata
2. AI assisted classification review with source text and extracted fields
3. Search results related documents with evidence snippets in a knowledge management application

## Сверка в Obsidian

В нативных кадрах `first-open` и `classification` источник и назначение расположены рядом, как в макетах 01 и 06 и на экране Mistral. После редактирования поля сами остаются рядом с источником. Результат локального расчёта занимает общую ширину. В `narrow` те же области идут сверху вниз, как в макете 19. Для просмотра нижней части нужен скролл.

В кадре `consent` реальный получатель, модель, источник инструкции и длина JSON видны до подтверждения. В `local-related` расположение и цитата читаются в пределах одной строки результата, как у Slite и Confluence. У каждого фрагмента свой флажок. Цвета, системные поля и окно подтверждения предоставляет тема Obsidian. Нативные кадры включают рамку приложения, табы и статусную строку, которых нет в целевых PNG.
