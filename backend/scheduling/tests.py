"""
Тест-кейси логіки колізій (аудиторія / група / викладач) та аудиту бази.

Запуск:
    python manage.py test scheduling -v 2
"""
from datetime import datetime, time, timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .conflicts import audit_all_conflicts, audit_summary, normalize_names
from .models import Booking, Resource

DAY = timezone.localdate() + timedelta(days=30)


def at(hhmm, day=DAY):
    h, m = map(int, hhmm.split(':'))
    return timezone.make_aware(datetime.combine(day, time(h, m)))


class Fixtures:
    @classmethod
    def setUpTestData(cls):
        cls.room1 = Resource.objects.create(name='Ауд. 101')
        cls.room2 = Resource.objects.create(name='Ауд. 102')
        cls.room3 = Resource.objects.create(name='Ауд. 103')

    def make(self, resource, start, end, group='', teacher='', title='Пара', save=True):
        b = Booking(resource=resource, title=title, group=group, teacher=teacher,
                    start_time=at(start), end_time=at(end))
        if save:
            b.save()
        return b

    def raw(self, resource, start, end, group='', teacher='', title='Імпорт'):
        """Вставка в обхід валідації — як при імпорті з зовнішнього API / SQL."""
        return Booking.objects.bulk_create([Booking(
            resource=resource, title=title, group=group, teacher=teacher,
            start_time=at(start), end_time=at(end))])[0]


# ---------------------------------------------------------------------------
# 1. Нормалізація
# ---------------------------------------------------------------------------
class NormalizeNamesTests(TestCase):
    def test_case_spaces_and_separators(self):
        self.assertEqual(normalize_names('  ФЕС-21 ,фес-22; '), {'фес-21', 'фес-22'})

    def test_inner_spaces_collapsed(self):
        self.assertEqual(normalize_names('Петренко   О.І.'), normalize_names('петренко о.і.'))

    def test_empty(self):
        self.assertEqual(normalize_names(''), set())
        self.assertEqual(normalize_names(None), set())
        self.assertEqual(normalize_names(' , ; '), set())


# ---------------------------------------------------------------------------
# 2. Валідація при збереженні (адмінка / ORM)
# ---------------------------------------------------------------------------
class ModelValidationTests(Fixtures, TestCase):
    # --- аудиторія ---
    def test_room_conflict(self):
        self.make(self.room1, '08:30', '10:05', group='ФЕС-21')
        with self.assertRaisesMessage(ValidationError, 'аудиторія'):
            self.make(self.room1, '09:00', '10:35', group='ФЕІ-31')

    def test_room_contained_interval(self):
        self.make(self.room1, '08:00', '12:00')
        with self.assertRaises(ValidationError):
            self.make(self.room1, '09:00', '10:00')

    def test_adjacent_bookings_are_not_conflict(self):
        self.make(self.room1, '08:30', '10:05', group='ФЕС-21', teacher='Петренко')
        self.make(self.room1, '10:05', '11:40', group='ФЕС-21', teacher='Петренко')
        self.assertEqual(Booking.objects.count(), 2)

    def test_different_room_group_teacher_ok(self):
        self.make(self.room1, '08:30', '10:05', group='ФЕС-21', teacher='Петренко')
        self.make(self.room2, '08:30', '10:05', group='ФЕС-22', teacher='Коваль')
        self.assertEqual(Booking.objects.count(), 2)

    # --- група ---
    def test_group_conflict_in_different_rooms(self):
        self.make(self.room1, '10:15', '11:50', group='ФЕС-22', teacher='Іваненко')
        with self.assertRaisesMessage(ValidationError, 'Група ФЕС-22'):
            self.make(self.room2, '10:15', '11:50', group='ФЕС-22', teacher='Мельник')

    def test_group_conflict_case_insensitive(self):
        self.make(self.room1, '10:15', '11:50', group='ФЕС-22')
        with self.assertRaises(ValidationError):
            self.make(self.room2, '11:00', '12:00', group='  фес-22 ')

    def test_group_in_stream_conflict(self):
        """Потокова лекція для ФЕС-21, ФЕС-23 конфліктує з окремою парою ФЕС-23."""
        self.make(self.room1, '13:50', '15:25', group='ФЕС-21, ФЕС-23')
        with self.assertRaisesMessage(ValidationError, 'ФЕС-23'):
            self.make(self.room2, '14:00', '15:35', group='ФЕС-23')

    def test_empty_group_never_conflicts(self):
        self.make(self.room1, '08:30', '10:05', group='')
        self.make(self.room2, '08:30', '10:05', group='')
        self.assertEqual(Booking.objects.count(), 2)

    # --- викладач ---
    def test_teacher_conflict(self):
        self.make(self.room1, '12:00', '13:35', group='ФЕІ-21', teacher='Петренко О.І.')
        with self.assertRaisesMessage(ValidationError, 'викладач'):
            self.make(self.room2, '12:30', '14:05', group='ФЕІ-22', teacher='петренко   о.і.')

    def test_co_teacher_conflict(self):
        self.make(self.room1, '12:00', '13:35', teacher='Петренко, Коваль')
        with self.assertRaises(ValidationError):
            self.make(self.room2, '12:00', '13:35', teacher='Коваль')

    # --- комбінації ---
    def test_multiple_conflicts_reported_together(self):
        self.make(self.room1, '15:35', '17:10', group='ФЕІ-41', teacher='Литвин')
        with self.assertRaises(ValidationError) as ctx:
            self.make(self.room1, '15:35', '17:10', group='ФЕІ-41', teacher='Литвин')
        msg = ' '.join(ctx.exception.messages)
        for word in ('аудиторія', 'група', 'викладач'):
            self.assertIn(word, msg)

    def test_editing_booking_does_not_conflict_with_itself(self):
        b = self.make(self.room1, '08:30', '10:05', group='ФЕС-21', teacher='Петренко')
        b.end_time = at('10:30')
        b.save()  # не повинно впасти
        b.refresh_from_db()
        self.assertEqual(b.end_time, at('10:30'))

    def test_start_after_end_rejected(self):
        with self.assertRaisesMessage(ValidationError, 'раніше'):
            self.make(self.room1, '10:00', '09:00')

    def test_same_time_other_day_ok(self):
        self.make(self.room1, '08:30', '10:05', group='ФЕС-21')
        Booking(resource=self.room1, title='x', group='ФЕС-21',
                start_time=at('08:30', DAY + timedelta(days=1)),
                end_time=at('10:05', DAY + timedelta(days=1))).save()
        self.assertEqual(Booking.objects.count(), 2)


# ---------------------------------------------------------------------------
# 3. Аудит усієї бази
# ---------------------------------------------------------------------------
class AuditTests(Fixtures, TestCase):
    def test_clean_database_has_no_conflicts(self):
        self.make(self.room1, '08:30', '10:05', group='А', teacher='X')
        self.make(self.room1, '10:05', '11:40', group='А', teacher='X')
        self.make(self.room2, '08:30', '10:05', group='Б', teacher='Y')
        self.assertEqual(audit_all_conflicts(), [])

    def test_audit_finds_records_inserted_bypassing_validation(self):
        a = self.make(self.room1, '08:30', '10:05', group='ФЕС-21')
        b = self.raw(self.room1, '09:00', '10:35', group='ФЕІ-31')
        report = audit_all_conflicts()
        self.assertEqual(len(report), 1)
        self.assertEqual(report[0]['types'], ['room'])
        self.assertEqual({report[0]['booking_a'].pk, report[0]['booking_b'].pk}, {a.pk, b.pk})
        self.assertEqual(report[0]['overlap_start'], at('09:00'))
        self.assertEqual(report[0]['overlap_end'], at('10:05'))

    def test_audit_group_and_teacher(self):
        self.raw(self.room1, '10:15', '11:50', group='ФЕС-22', teacher='A')
        self.raw(self.room2, '10:15', '11:50', group='фес-22', teacher='B')
        self.raw(self.room1, '12:00', '13:35', teacher='Петренко')
        self.raw(self.room2, '12:30', '14:05', teacher='ПЕТРЕНКО')
        report = audit_all_conflicts()
        self.assertEqual(sorted(r['types'][0] for r in report), ['group', 'teacher'])

    def test_triple_duplicate_is_one_pair_with_three_types(self):
        self.raw(self.room3, '15:35', '17:10', group='ФЕІ-41', teacher='Литвин')
        self.raw(self.room3, '15:35', '17:10', group='ФЕІ-41', teacher='Литвин')
        report = audit_all_conflicts()
        self.assertEqual(len(report), 1)
        self.assertEqual(report[0]['types'], ['room', 'group', 'teacher'])

    def test_chain_of_overlaps(self):
        """A перетинається з B і C, але B і C між собою — ні: 2 колізії."""
        self.raw(self.room1, '08:00', '12:00')
        self.raw(self.room1, '08:30', '10:00')
        self.raw(self.room1, '10:00', '11:00')
        self.assertEqual(len(audit_all_conflicts()), 2)

    def test_three_mutually_overlapping(self):
        for _ in range(3):
            self.raw(self.room1, '09:00', '10:00')
        self.assertEqual(len(audit_all_conflicts()), 3)  # C(3,2)

    def test_summary(self):
        self.raw(self.room3, '15:35', '17:10', group='G', teacher='T')
        self.raw(self.room3, '15:35', '17:10', group='G', teacher='T')
        self.raw(self.room1, '08:00', '09:00')
        s = audit_summary(audit_all_conflicts(), Booking.objects.count())
        self.assertEqual(s['checked'], 3)
        self.assertEqual(s['conflicts_count'], 1)
        self.assertEqual(s['involved_bookings'], 2)
        self.assertEqual(s['by_type'], {'room': 1, 'group': 1, 'teacher': 1})

    def test_demo_seed_scenario(self):
        """Демо-набір із seed_conflict_demo дає рівно 5 очікуваних колізій."""
        for i in range(10):
            Resource.objects.create(name=f'Demo room {i}')
        call_command('seed_conflict_demo', stdout=StringIO())
        report = audit_all_conflicts(Booking.objects.filter(title__startswith='[DEMO]'))
        s = audit_summary(report, 0)
        self.assertEqual(s['conflicts_count'], 5)
        self.assertEqual(s['by_type'], {'room': 2, 'group': 3, 'teacher': 2})

    def test_audit_command_output(self):
        self.raw(self.room1, '09:00', '10:00')
        self.raw(self.room1, '09:30', '10:30')
        out = StringIO()
        call_command('audit_conflicts', stdout=out)
        self.assertIn('Колізій: 1', out.getvalue())


# ---------------------------------------------------------------------------
# 4. REST API
# ---------------------------------------------------------------------------
class ApiTests(Fixtures, APITestCase):
    def post(self, resource, start, end, **extra):
        return self.client.post('/api/bookings/', {
            'resource': resource.pk, 'title': 'API', 'start_time': at(start).isoformat(),
            'end_time': at(end).isoformat(), **extra}, format='json')

    def test_api_rejects_group_conflict(self):
        self.assertEqual(self.post(self.room1, '08:30', '10:05', group='ФЕС-21').status_code, 201)
        r = self.post(self.room2, '09:00', '10:00', group='ФЕС-21')
        self.assertEqual(r.status_code, 400)
        self.assertIn('group', r.data['conflict_types'])

    def test_api_rejects_teacher_conflict(self):
        self.post(self.room1, '08:30', '10:05', teacher='Петренко')
        r = self.post(self.room2, '08:30', '10:05', teacher='петренко')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.data['conflict_types'], ['teacher'])

    def test_api_patch_checks_conflicts(self):
        self.post(self.room1, '08:30', '10:05', group='ФЕС-21')
        b = self.post(self.room2, '10:15', '11:50', group='ФЕС-21').data
        r = self.client.patch(f"/api/bookings/{b['id']}/", {'start_time': at('09:00').isoformat()}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_audit_endpoint(self):
        self.raw(self.room1, '09:00', '10:00', group='G')
        self.raw(self.room2, '09:30', '10:30', group='g')
        r = self.client.get('/api/bookings/audit/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['conflicts_count'], 1)
        self.assertEqual(r.data['conflicts'][0]['types'], ['group'])
        self.assertIn('booking_a', r.data['conflicts'][0])


# ---------------------------------------------------------------------------
# 5. Адмінка: кнопка аудиту
# ---------------------------------------------------------------------------
class AdminAuditTests(Fixtures, TestCase):
    def setUp(self):
        user = get_user_model().objects.create_superuser('admin', 'a@a.a', 'pass')
        self.client.force_login(user)

    def test_changelist_has_audit_button(self):
        r = self.client.get(reverse('admin:scheduling_booking_changelist'))
        self.assertContains(r, reverse('admin:scheduling_booking_audit'))

    def test_audit_page_shows_conflicts(self):
        self.raw(self.room1, '09:00', '10:00', title='Перша')
        self.raw(self.room1, '09:30', '10:30', title='Друга')
        r = self.client.get(reverse('admin:scheduling_booking_audit'))
        self.assertContains(r, 'Знайдено 1 колізій')
        self.assertContains(r, 'Перша')
        self.assertContains(r, 'Друга')

    def test_audit_page_clean(self):
        self.make(self.room1, '09:00', '10:00')
        r = self.client.get(reverse('admin:scheduling_booking_audit'))
        self.assertContains(r, 'Колізій не виявлено')

    def test_conflict_filter(self):
        self.raw(self.room1, '09:00', '10:00', title='Конфлікт-1')
        self.raw(self.room1, '09:30', '10:30', title='Конфлікт-2')
        self.make(self.room2, '09:00', '10:00', title='Чиста')
        r = self.client.get(reverse('admin:scheduling_booking_changelist') + '?conflict=any')
        self.assertContains(r, 'Конфлікт-1')
        self.assertNotContains(r, 'Чиста')
