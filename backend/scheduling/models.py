from django.db import models
from django.core.exceptions import ValidationError
from django.utils import timezone

from .conflicts import find_conflicts_for, conflict_messages

class Resource(models.Model):
    RESOURCE_TYPES = [
        ('room', 'Аудиторія / Приміщення'),
        ('equipment', 'Обладнання'),
        ('person', 'Викладач / Персонал'),
    ]

    name = models.CharField(max_length=150, verbose_name="Назва ресурсу")
    resource_type = models.CharField(max_length=50, choices=RESOURCE_TYPES, default='room', verbose_name="Тип ресурсу")
    description = models.TextField(blank=True, verbose_name="Опис")

    def __str__(self):
        return f"{self.name} ({self.get_resource_type_display()})"


class Booking(models.Model):
    resource = models.ForeignKey(Resource, on_delete=models.CASCADE, related_name='bookings', verbose_name="Ресурс")
    title = models.CharField(max_length=200, verbose_name="Назва події / Завдання")
    group = models.CharField(
        max_length=200, blank=True, default='', verbose_name="Група(и)",
        help_text="Одна або кілька груп через кому, напр.: ФЕС-21, ФЕС-22",
    )
    teacher = models.CharField(
        max_length=200, blank=True, default='', verbose_name="Викладач(і)",
        help_text="ПІБ викладача; кількох — через кому",
    )
    start_time = models.DateTimeField(verbose_name="Початок")
    end_time = models.DateTimeField(verbose_name="Кінець")
    created_at = models.DateTimeField(auto_now_add=True)

    def clean(self):
        super().clean()
        if self.start_time and self.end_time:
            if self.start_time >= self.end_time:
                raise ValidationError("Час початку повинен бути раніше часу завершення.")

            # Колізії за аудиторією, групою та викладачем (див. scheduling/conflicts.py)
            conflicts = find_conflicts_for(self)
            if conflicts:
                raise ValidationError(conflict_messages(self, conflicts))

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.title} | {self.resource.name} ({self.start_time.strftime('%d.%m %H:%M')} - {self.end_time.strftime('%d.%m %H:%M')})"