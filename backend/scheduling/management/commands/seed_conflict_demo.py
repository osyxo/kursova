"""
Демонстраційний набір даних для захисту курсової.

Створює бронювання на найближчий понеділок, частина з яких НАВМИСНО конфліктує.
Записи вставляються через bulk_create — тобто в обхід валідації (так само,
як це було б при імпорті з зовнішнього API чи прямому SQL). Після цього
кнопка «🔍 Перевірити колізії» в адмінці / на сайті має їх знайти.

    python manage.py seed_conflict_demo          # додати демо-дані
    python manage.py seed_conflict_demo --clear  # видалити демо-дані
"""
from datetime import datetime, time, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from scheduling.models import Booking, Resource

DEMO_PREFIX = '[DEMO] '

# (аудиторія_idx, назва, група, викладач, початок, кінець, коментар-очікування)
SCENARIOS = [
    # --- 1. Колізія аудиторії: дві різні групи в одній аудиторії ---
    (0, 'Бази даних (лекція)', 'ФЕС-21', 'Петренко О.І.', '08:30', '10:05', 'OK'),
    (0, 'Схемотехніка', 'ФЕІ-31', 'Коваль М.В.', '09:00', '10:35', 'КОЛІЗІЯ: аудиторія з #1'),
    # --- 2. Колізія групи: група ФЕС-22 одночасно у двох аудиторіях ---
    (1, 'Фізика (практика)', 'ФЕС-22', 'Іваненко Т.С.', '10:15', '11:50', 'OK'),
    (2, 'Англійська мова', 'фес-22', 'Мельник Н.П.', '10:15', '11:50', 'КОЛІЗІЯ: група (регістр не важливий)'),
    # --- 3. Колізія викладача: Петренко веде дві пари одночасно ---
    (3, 'Бази даних (лаб.)', 'ФЕІ-21', 'Петренко О.І.', '12:00', '13:35', 'OK'),
    (4, 'Бази даних (лаб.)', 'ФЕІ-22', 'петренко   о.і.', '12:30', '14:05', 'КОЛІЗІЯ: викладач (зайві пробіли)'),
    # --- 4. Потокова лекція: група ФЕС-21 входить у потік і водночас має іншу пару ---
    (5, 'Вища математика (потік)', 'ФЕС-21, ФЕС-23', 'Бойко Р.Л.', '13:50', '15:25', 'OK'),
    (6, 'Програмування (лаб.)', 'ФЕС-21', 'Шевчук А.А.', '14:00', '15:35', 'КОЛІЗІЯ: група з потоку'),
    # --- 5. Потрійна колізія: та сама аудиторія + група + викладач (дубль запису) ---
    (7, 'Операційні системи', 'ФЕІ-41', 'Литвин Д.О.', '15:35', '17:10', 'OK'),
    (7, 'Операційні системи (дубль імпорту)', 'ФЕІ-41', 'Литвин Д.О.', '15:35', '17:10', 'КОЛІЗІЯ: усі три'),
    # --- 6. Граничний випадок: суміжні пари — НЕ колізія ---
    (8, 'Мікроконтролери', 'ФЕМ-11', 'Гнатюк С.В.', '08:30', '10:05', 'OK'),
    (8, 'Мікроконтролери (2 пара)', 'ФЕМ-11', 'Гнатюк С.В.', '10:05', '11:40', 'OK: суміжні, без перетину'),
    # --- 7. Різні аудиторії, групи, викладачі в один час — НЕ колізія ---
    (9, 'Теорія кіл', 'ФЕП-21', 'Савчук І.М.', '08:30', '10:05', 'OK: усе різне'),
]


class Command(BaseCommand):
    help = "Створює демонстраційні бронювання з навмисними колізіями (в обхід валідації)."

    def add_arguments(self, parser):
        parser.add_argument('--clear', action='store_true', help='Лише видалити демо-записи')

    def handle(self, *args, **opts):
        deleted, _ = Booking.objects.filter(title__startswith=DEMO_PREFIX).delete()
        if deleted:
            self.stdout.write(f"Видалено старих демо-записів: {deleted}")
        if opts['clear']:
            return

        rooms = list(Resource.objects.order_by('id')[:10])
        if len(rooms) < 10:
            self.stderr.write("Потрібно щонайменше 10 ресурсів. Спершу виконайте: python manage.py seed_drahomanova")
            return

        today = timezone.localdate()
        monday = today + timedelta(days=(7 - today.weekday()) % 7 or 7)
        tz = timezone.get_current_timezone()

        def at(hhmm):
            h, m = map(int, hhmm.split(':'))
            return timezone.make_aware(datetime.combine(monday, time(h, m)), tz)

        objs = [
            Booking(resource=rooms[r], title=DEMO_PREFIX + t, group=g, teacher=tch,
                    start_time=at(s), end_time=at(e))
            for r, t, g, tch, s, e, _ in SCENARIOS
        ]
        Booking.objects.bulk_create(objs)  # навмисно БЕЗ full_clean()

        self.stdout.write(self.style.SUCCESS(
            f"Створено {len(objs)} демо-бронювань на {monday:%d.%m.%Y} (понеділок)."
        ))
        for (r, t, g, tch, s, e, note) in SCENARIOS:
            style = self.style.WARNING if note.startswith('КОЛІЗІЯ') else self.style.SUCCESS
            self.stdout.write(style(f"  {s}-{e} | {t:<36} | {g:<15} | {tch:<16} | {note}"))
        self.stdout.write("\nОчікуваний результат аудиту: 5 колізій "
                          "(аудиторія: 2, група: 3, викладач: 2 — пара-дубль рахується в усіх трьох типах).")
        self.stdout.write("Перевірте: python manage.py audit_conflicts  або кнопку в адмінці.")
