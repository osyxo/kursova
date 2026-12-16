from django.core.management.base import BaseCommand
from scheduling.models import Resource

ROOMS_DATA = [
    # Факультет електроніки та комп'ютерних технологій ЛНУ ім. Івана Франка (вул. Драгоманова, 50)
    {
        "name": "Аудиторія 1 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Велика лекційна аудиторія на 1-му поверсі. Корпус ФЕКТ (вул. Драгоманова, 50)."
    },
    {
        "name": "Аудиторія 2 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Лекційна аудиторія на 1-му поверсі. Корпус ФЕКТ (вул. Драгоманова, 50)."
    },
    {
        "name": "Аудиторія 3 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Семінарська аудиторія на 1-му поверсі. Корпус ФЕКТ (вул. Драгоманова, 50)."
    },
    {
        "name": "Аудиторія 4 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Семінарська аудиторія на 1-му поверсі. Корпус ФЕКТ (вул. Драгоманова, 50)."
    },
    {
        "name": "Аудиторія 5 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Навчальна аудиторія для практичних занять на 1-му поверсі. Корпус ФЕКТ."
    },
    {
        "name": "Комп'ютерна лабораторія №10 (ауд. 101, Драгоманова, 50)",
        "resource_type": "room",
        "description": "Комп'ютерний клас (1-й поверх), обладнаний ПК для лабораторних занять."
    },
    {
        "name": "Комп'ютерна лабораторія №14 (ауд. 105, Драгоманова, 50)",
        "resource_type": "room",
        "description": "Спеціалізована комп'ютерна лабораторія (1-й поверх)."
    },
    {
        "name": "Лабораторія 106 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Навчальна лабораторія операційних систем та комп'ютерних мереж (1-й поверх)."
    },
    {
        "name": "Аудиторія 201 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Навчальна аудиторія для наукових семінарів та занять (2-й поверх)."
    },
    {
        "name": "Комп'ютерна лабораторія №5 (ауд. 203, Драгоманова, 50)",
        "resource_type": "room",
        "description": "Комп'ютерний клас обчислювальної техніки та програмного забезпечення (2-й поверх)."
    },
    {
        "name": "Аудиторія 204 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Навчальна аудиторія кафедри системного проектування (2-й поверх)."
    },
    {
        "name": "Комп'ютерна лабораторія №9 (ауд. 205, Драгоманова, 50)",
        "resource_type": "room",
        "description": "Лабораторія мікроелектроніки та вбудованих систем (2-й поверх)."
    },
    {
        "name": "Комп'ютерна лабораторія №8 (ауд. 301, Драгоманова, 50)",
        "resource_type": "room",
        "description": "Лабораторія штучного інтелекту та аналізу даних (3-й поверх)."
    },
    {
        "name": "Комп'ютерна лабораторія №11 (ауд. 305, Драгоманова, 50)",
        "resource_type": "room",
        "description": "Лабораторія хмарних обчислень та веб-технологій (3-й поверх)."
    },
    {
        "name": "Лабораторія 416 (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Навчально-наукова лабораторія кафедри фізичної та біомедичної електроніки."
    },
    {
        "name": "Студентський простір / Коворкінг (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Зона вільної праці, студентських проєктів, хакатонів та зустрічей ФЕКТ."
    },
    {
        "name": "Конференц-зал факультету (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Зал для засідань вченої ради, захистів дипломів та наукових семінарів ФЕКТ."
    },
    {
        "name": "Деканат ФЕКТ (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Адміністративне приміщення деканату факультету електроніки та комп'ютерних технологій."
    },
    {
        "name": "Партнерська ІТ-лабораторія ФЕКТ (Драгоманова, 50)",
        "resource_type": "room",
        "description": "Спеціалізована ІТ-кімната для тренінгів, практик та спільних воркшопів із компаніями."
    },
    {
        "name": "Мобільний проектор Epson 4K (Драгоманова, 50)",
        "resource_type": "equipment",
        "description": "Переносний мультимедійний проектор з екраном для презентацій у корпусі на Драгоманова, 50."
    },
    {
        "name": "Інтерактивна панель SMART Board (Драгоманова, 50)",
        "resource_type": "equipment",
        "description": "Мобільна інтерактивна сенсорна панель для лекцій та воркшопів на Драгоманова, 50."
    },
]


class Command(BaseCommand):
    help = "Залишає та оновлює лише аудиторії й кімнати ФЕКТ ЛНУ ім. Івана Франка (вул. Драгоманова, 50)"

    def handle(self, *args, **options):
        self.stdout.write("Налаштування аудиторій та кімнат ФЕКТ (вул. Драгоманова, 50)...")

        allowed_names = {item["name"] for item in ROOMS_DATA}

        # Видаляємо ресурси інших корпусів/факультетів (наприклад, Драгоманова 12 і 19)
        removed_count, _ = Resource.objects.exclude(name__in=allowed_names).delete()

        count_created = 0
        count_updated = 0
        for item in ROOMS_DATA:
            obj, created = Resource.objects.get_or_create(
                name=item["name"],
                defaults={
                    "resource_type": item["resource_type"],
                    "description": item["description"],
                }
            )
            if created:
                count_created += 1
            else:
                if obj.description != item["description"] or obj.resource_type != item["resource_type"]:
                    obj.description = item["description"]
                    obj.resource_type = item["resource_type"]
                    obj.save()
                    count_updated += 1

        self.stdout.write(self.style.SUCCESS(
            f"Готово! Створено: {count_created}, оновлено: {count_updated}, видалено зайвих: {removed_count}. "
            f"Загалом у базі (ФЕКТ, Драгоманова, 50): {Resource.objects.count()} ресурсів."
        ))
