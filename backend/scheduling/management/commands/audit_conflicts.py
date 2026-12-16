from django.core.management.base import BaseCommand
from django.utils import timezone

from scheduling.conflicts import audit_all_conflicts, audit_summary
from scheduling.models import Booking


class Command(BaseCommand):
    help = "Аудит колізій (аудиторія / група / викладач) по всій базі даних бронювань."

    def add_arguments(self, parser):
        parser.add_argument('--future', action='store_true', help='Перевіряти лише ще не завершені бронювання')
        parser.add_argument('--fail', action='store_true', help='Завершитися з кодом 1, якщо знайдено колізії (для CI)')

    def handle(self, *args, **opts):
        qs = Booking.objects.all()
        if opts['future']:
            qs = qs.filter(end_time__gt=timezone.now())
        report = audit_all_conflicts(qs)
        s = audit_summary(report, qs.count())

        self.stdout.write(f"Перевірено бронювань: {s['checked']}")
        self.stdout.write(
            f"Колізій: {s['conflicts_count']} (аудиторія: {s['by_type']['room']}, "
            f"група: {s['by_type']['group']}, викладач: {s['by_type']['teacher']})"
        )
        for i, r in enumerate(report, 1):
            a, b = r['booking_a'], r['booking_b']
            start = timezone.localtime(r['overlap_start']).strftime('%d.%m.%Y %H:%M')
            end = timezone.localtime(r['overlap_end']).strftime('%H:%M')
            self.stdout.write(self.style.WARNING(
                f"{i:>3}. [{', '.join(r['types_display'])}] {start}–{end}: "
                f"#{a.pk} «{a.title}» ↔ #{b.pk} «{b.title}» ({'; '.join(r['details'])})"
            ))
        if not report:
            self.stdout.write(self.style.SUCCESS("✅ Колізій не виявлено."))
        elif opts['fail']:
            raise SystemExit(1)
