from django.contrib import admin, messages
from django.template.response import TemplateResponse
from django.urls import path, reverse
from django.utils import timezone

from .models import Resource, Booking
from .conflicts import audit_all_conflicts, audit_summary, CONFLICT_TYPES


@admin.register(Resource)
class ResourceAdmin(admin.ModelAdmin):
    list_display = ('name', 'resource_type', 'description')
    list_filter = ('resource_type',)
    search_fields = ('name', 'description')
    ordering = ('name',)


class HasConflictFilter(admin.SimpleListFilter):
    """Фільтр у правій панелі: показати лише бронювання, що беруть участь у колізіях."""
    title = 'колізії'
    parameter_name = 'conflict'

    def lookups(self, request, model_admin):
        return [('any', '⚠️ Є будь-яка колізія')] + [
            (k, f'⚠️ {label}') for k, label in CONFLICT_TYPES.items()
        ] + [('none', '✅ Без колізій')]

    def queryset(self, request, queryset):
        value = self.value()
        if not value:
            return queryset
        ids = set()
        for r in audit_all_conflicts():
            if value in ('any', 'none') or value in r['types']:
                ids.add(r['booking_a'].pk)
                ids.add(r['booking_b'].pk)
        if value == 'none':
            return queryset.exclude(pk__in=ids)
        return queryset.filter(pk__in=ids)


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ('title', 'resource', 'group', 'teacher', 'start_time', 'end_time', 'created_at')
    list_filter = (HasConflictFilter, 'resource', 'start_time')
    search_fields = ('title', 'resource__name', 'group', 'teacher')
    ordering = ('-created_at',)
    actions = ['audit_selected']
    change_list_template = 'admin/scheduling/booking/change_list.html'

    class Media:
        js = ('admin/js/booking_sync.js',)

    def get_urls(self):
        custom = [
            path(
                'audit-conflicts/',
                self.admin_site.admin_view(self.audit_view),
                name='scheduling_booking_audit',
            ),
        ]
        return custom + super().get_urls()

    def _render_audit(self, request, queryset, scope_label):
        report = audit_all_conflicts(queryset)
        context = {
            **self.admin_site.each_context(request),
            'opts': self.model._meta,
            'title': 'Аудит колізій розкладу',
            'scope_label': scope_label,
            'summary': audit_summary(report, queryset.count()),
            'report': report,
            'conflict_types': CONFLICT_TYPES,
            'checked_at': timezone.localtime(),
            'changelist_url': reverse('admin:scheduling_booking_changelist'),
        }
        return TemplateResponse(request, 'admin/scheduling/booking/audit.html', context)

    def audit_view(self, request):
        """Кнопка «🔍 Перевірити колізії» — аудит усієї бази даних."""
        qs = Booking.objects.all()
        scope = 'уся база даних'
        if request.GET.get('future') == '1':
            qs = qs.filter(end_time__gt=timezone.now())
            scope = 'лише актуальні (ще не завершені) бронювання'
        return self._render_audit(request, qs, scope)

    @admin.action(description='🔍 Перевірити вибрані бронювання на колізії')
    def audit_selected(self, request, queryset):
        if queryset.count() < 2:
            self.message_user(request, 'Виберіть щонайменше два бронювання.', messages.WARNING)
            return None
        return self._render_audit(request, queryset, f'вибрані бронювання ({queryset.count()})')
