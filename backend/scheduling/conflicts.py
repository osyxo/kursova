"""
Єдина логіка виявлення колізій у розкладі.

Колізія — це перетин у часі двох бронювань, які ділять спільний "вимір":
  * room    — та сама аудиторія / ресурс;
  * group   — та сама навчальна група (студенти не можуть бути на двох парах одночасно);
  * teacher — той самий викладач (не може вести дві пари одночасно).

Інтервали напіввідкриті [start, end): пара 08:30–10:05 і пара 10:05–11:40
НЕ конфліктують.

Поля group / teacher можуть містити кілька значень через кому або крапку з комою
(наприклад, потокова лекція "ФЕС-21, ФЕС-22" або два викладачі на лабораторній).
Порівняння нечутливе до регістру та зайвих пробілів.

Модуль використовується в трьох місцях:
  1. Booking.clean()            — перевірка при збереженні з адмінки / ORM;
  2. BookingSerializer.validate — перевірка при створенні через REST API;
  3. audit_all_conflicts()      — повний аудит бази (кнопка в адмінці, API, команда).
"""
import re
from collections import defaultdict

from django.utils import timezone

CONFLICT_TYPES = {
    'room': 'Аудиторія',
    'group': 'Група',
    'teacher': 'Викладач',
}

_SPLIT_RE = re.compile(r'[,;]')
_SPACES_RE = re.compile(r'\s+')


def normalize_names(value):
    """'  ФЕС-21 ,фес-22; ' -> {'фес-21', 'фес-22'}"""
    if not value:
        return set()
    result = set()
    for part in _SPLIT_RE.split(value):
        part = _SPACES_RE.sub(' ', part).strip().casefold()
        if part:
            result.add(part)
    return result


def _fmt(dt):
    return timezone.localtime(dt).strftime('%H:%M %d.%m.%Y') if timezone.is_aware(dt) else dt.strftime('%H:%M %d.%m.%Y')


def booking_keys(booking):
    """Повертає набір ключів (тип, значення), за якими бронювання може конфліктувати."""
    keys = {('room', booking.resource_id)}
    keys |= {('group', g) for g in normalize_names(booking.group)}
    keys |= {('teacher', t) for t in normalize_names(booking.teacher)}
    return keys


def _reason_text(kind, booking, other):
    if kind == 'room':
        return f"аудиторія '{booking.resource.name}' уже зайнята"
    if kind == 'group':
        shared = normalize_names(booking.group) & normalize_names(other.group)
        return f"група {', '.join(sorted(s.upper() for s in shared))} уже має пару"
    shared = normalize_names(booking.teacher) & normalize_names(other.teacher)
    return f"викладач {', '.join(sorted(s.title() for s in shared))} уже веде пару"


# --------------------------------------------------------------------------
# 1. Перевірка одного бронювання (до збереження)
# --------------------------------------------------------------------------
def find_conflicts_for(booking, queryset=None):
    """
    Шукає всі збережені бронювання, з якими `booking` (ще не збережене або змінене)
    конфліктує. Повертає список (other_booking, [типи_колізій]).
    """
    from .models import Booking

    if not (booking.start_time and booking.end_time and booking.resource_id):
        return []

    qs = queryset if queryset is not None else Booking.objects.all()
    qs = qs.select_related('resource').filter(
        start_time__lt=booking.end_time,
        end_time__gt=booking.start_time,
    )
    if booking.pk:
        qs = qs.exclude(pk=booking.pk)

    my_keys = booking_keys(booking)
    result = []
    for other in qs.order_by('start_time'):
        shared = my_keys & booking_keys(other)
        if shared:
            kinds = sorted({k for k, _ in shared}, key=list(CONFLICT_TYPES).index)
            result.append((other, kinds))
    return result


def conflict_messages(booking, conflicts):
    """Людиночитні повідомлення про колізії для ValidationError."""
    messages = []
    for other, kinds in conflicts:
        reasons = '; '.join(_reason_text(k, booking, other) for k in kinds)
        messages.append(
            f"Часовий конфлікт ({', '.join(CONFLICT_TYPES[k] for k in kinds).lower()})! "
            f"{reasons[0].upper() + reasons[1:]} — подія '{other.title}' "
            f"з {_fmt(other.start_time)} до {_fmt(other.end_time)}."
        )
    return messages


# --------------------------------------------------------------------------
# 2. Аудит усієї бази
# --------------------------------------------------------------------------
def audit_all_conflicts(queryset=None):
    """
    Повний аудит: знаходить УСІ пари бронювань, що перетинаються в часі
    і ділять аудиторію, групу або викладача.

    Потрібен, бо записи можуть потрапити в БД в обхід валідації:
    bulk_create / QuerySet.update(), імпорт фікстур (loaddata), прямий SQL,
    зовнішні інтеграції, а також дані, створені до появи правил для груп/викладачів.

    Алгоритм: для кожного ключа (аудиторія / група / викладач) бронювання
    сортуються за початком і проходяться "скануючою прямою" — O(n log n + k),
    де k — кількість знайдених колізій.

    Повертає список словників (по одному на пару бронювань), відсортований за часом.
    """
    from .models import Booking

    qs = queryset if queryset is not None else Booking.objects.all()
    bookings = list(qs.select_related('resource'))

    buckets = defaultdict(list)
    for b in bookings:
        for key in booking_keys(b):
            buckets[key].append(b)

    pairs = {}  # (id_a, id_b) -> {'a', 'b', 'kinds': set, 'details': dict}
    for (kind, value), items in buckets.items():
        if len(items) < 2:
            continue
        items.sort(key=lambda x: (x.start_time, x.pk))
        active = []  # бронювання, що ще "тривають" на поточному кроці
        for cur in items:
            active = [a for a in active if a.end_time > cur.start_time]
            for prev in active:
                a, b = (prev, cur) if prev.pk < cur.pk else (cur, prev)
                entry = pairs.setdefault((a.pk, b.pk), {'a': a, 'b': b, 'kinds': set(), 'details': {}})
                entry['kinds'].add(kind)
                entry['details'].setdefault(kind, set()).add(value)
            active.append(cur)

    order = list(CONFLICT_TYPES)
    report = []
    for entry in pairs.values():
        a, b = entry['a'], entry['b']
        kinds = sorted(entry['kinds'], key=order.index)
        details = []
        for k in kinds:
            if k == 'room':
                details.append(f"Аудиторія: {a.resource.name}")
            elif k == 'group':
                details.append("Група: " + ', '.join(sorted(v.upper() for v in entry['details'][k])))
            else:
                details.append("Викладач: " + ', '.join(sorted(v.title() for v in entry['details'][k])))
        report.append({
            'types': kinds,
            'types_display': [CONFLICT_TYPES[k] for k in kinds],
            'details': details,
            'overlap_start': max(a.start_time, b.start_time),
            'overlap_end': min(a.end_time, b.end_time),
            'booking_a': a,
            'booking_b': b,
        })
    report.sort(key=lambda r: (r['overlap_start'], r['booking_a'].pk, r['booking_b'].pk))
    return report


def audit_summary(report, total_checked):
    counts = {k: 0 for k in CONFLICT_TYPES}
    involved = set()
    for r in report:
        for k in r['types']:
            counts[k] += 1
        involved.add(r['booking_a'].pk)
        involved.add(r['booking_b'].pk)
    return {
        'checked': total_checked,
        'conflicts_count': len(report),
        'involved_bookings': len(involved),
        'by_type': counts,
    }
